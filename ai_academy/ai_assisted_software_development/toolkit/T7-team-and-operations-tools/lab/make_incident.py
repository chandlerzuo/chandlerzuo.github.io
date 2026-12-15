#!/usr/bin/env python3
"""Generate the T7 mock incident pack. All data is synthetic.

    python3 make_incident.py            # writes ./incident/
    python3 make_incident.py --out DIR --seed 2026

Creates:
  incident/alert.json          the page that woke someone up (with pager events)
  incident/app.log.jsonl       ~5,400 request logs + deploy events for checkout-api
  incident/metrics.csv         per-minute rps, p50/p95/p99 latency, error rate, versions
  incident/traces/slow.json    one trace of a slow confirm request (spans)
  incident/traces/fast.json    the same endpoint before the deploy
  incident/dashboard.html      a self-contained dashboard (SVG), open it in a browser
  incident/chat.md             the incident channel, as exported text
  incident/runbook.md          a copy of ./runbook.md (what the alert links to)

Terms: a *deploy* ships a new version to servers; a *pod* is one running copy of
the service; a *trace* records one request's steps (spans); a *red herring* is a
misleading clue.

The story (don't read this before doing the lab): a deploy of checkout-api
v2.31.0 introduced one query per seat in the confirm endpoint. Under load the
DB pool saturates, confirm requests time out (504), and other endpoints slow
down. A DB maintenance notice in the channel is a red herring. v2.31.0 also
logs request headers at DEBUG, which leaks bearer tokens into the logs.
"""
import argparse
import csv
import json
import os
import random
import shutil
from datetime import datetime, timedelta, timezone

DAY = datetime(2026, 11, 18, 13, 30, tzinfo=timezone.utc)
MINUTES = 90                      # 13:30 .. 14:59
PER_MIN = 120
PODS = ["checkout-7f9c-a", "checkout-7f9c-b", "checkout-7f9c-c"]
OLD, NEW = "v2.30.4", "v2.31.0"
# deploy rolls one pod per minute; rollback likewise
DEPLOY = {PODS[0]: (14, 2), PODS[1]: (14, 3), PODS[2]: (14, 4)}
ROLLBACK = {PODS[0]: (14, 30), PODS[1]: (14, 31), PODS[2]: (14, 33)}
ENDPOINTS = [
    ("GET", "/v1/events", 0.25, 35),
    ("GET", "/v1/events/{id}/seats", 0.30, 55),
    ("POST", "/v1/holds", 0.20, 70),
    ("POST", "/v1/holds/{id}/confirm", 0.20, 140),
    ("GET", "/healthz", 0.05, 2),
]
TIMEOUT_MS = 3000


def at(h, m, s=0.0):
    return DAY.replace(hour=h, minute=m) + timedelta(seconds=s)


def iso(t):
    return t.strftime("%Y-%m-%dT%H:%M:%S.") + f"{t.microsecond // 1000:03d}Z"


def version_of(pod, t):
    d, r = at(*DEPLOY[pod]), at(*ROLLBACK[pod])
    return NEW if d <= t < r else OLD


def percentile(sorted_vals, p):
    if not sorted_vals:
        return 0
    k = max(0, min(len(sorted_vals) - 1, int(round(p * len(sorted_vals) + 0.5)) - 1))
    return sorted_vals[k]


def gen(seed):
    rnd = random.Random(seed)
    logs, reqs = [], []
    for pod in PODS:
        logs.append((at(*DEPLOY[pod]), {"level": "INFO", "service": "checkout-api", "pod": pod, "version": NEW, "msg": f"deploy: now serving {NEW} (change: 'batch seat confirm refactor', PR #1482)"}))
        logs.append((at(*ROLLBACK[pod]), {"level": "WARN", "service": "checkout-api", "pod": pod, "version": OLD, "msg": f"deploy: rolled back to {OLD} (requested by oncall)"}))
    for m in range(MINUTES):
        minute_start = DAY + timedelta(minutes=m)
        n = PER_MIN + rnd.randint(-12, 12)
        offs = sorted(rnd.uniform(0, 60) for _ in range(n))
        new_pods = sum(version_of(p, minute_start + timedelta(seconds=30)) == NEW for p in PODS)
        for off in offs:
            t = minute_start + timedelta(seconds=off)
            pod = rnd.choice(PODS)
            ver = version_of(pod, t)
            r, acc = rnd.random(), 0
            for method, path, w, base in ENDPOINTS:
                acc += w
                if r <= acc:
                    break
            lat = max(1, int(rnd.lognormvariate(0, 0.35) * base))
            status, msg = 200, "ok"
            if method == "POST" and path == "/v1/holds":
                status = 201
            seats = rnd.randint(1, 6)
            # the pool saturates gradually after the first pod switches
            ramp = min(1.0, max(0.0, (t - at(14, 2)).total_seconds() / 900))
            if ver == NEW and path == "/v1/holds/{id}/confirm":
                # one SELECT per seat, each waiting on a saturated pool
                lat = 160 + int(seats * rnd.randint(120, 260) * (1 + 1.2 * ramp))
                if lat >= TIMEOUT_MS or rnd.random() < 0.30 * ramp:
                    lat, status, msg = TIMEOUT_MS, 504, "upstream timeout: db pool exhausted (waited 3000ms)"
            elif ver == NEW or new_pods >= 2:
                # pool contention slows everything sharing the DB
                lat = int(lat * (1.2 + 0.25 * new_pods + 1.2 * ramp))
                if path != "/healthz" and rnd.random() < 0.01 * new_pods * ramp:
                    lat, status, msg = TIMEOUT_MS, 504, "upstream timeout: db pool exhausted (waited 3000ms)"
            if status == 200 and path != "/healthz" and rnd.random() < 0.004:
                status, msg = 500, "unhandled ValueError: invalid seat id"
            if status == 200 and path != "/healthz" and rnd.random() < 0.006:
                status, msg = 401, "invalid token"
            trace = "%032x" % rnd.getrandbits(128)
            rec = {"level": "ERROR" if status >= 500 else "WARN" if status >= 400 else "INFO",
                   "service": "checkout-api", "pod": pod, "version": ver, "method": method, "path": path,
                   "status": status, "latency_ms": lat, "trace_id": trace, "user": f"u{rnd.randint(1000, 9999)}", "msg": msg}
            if path == "/v1/holds/{id}/confirm":
                rec["seats"] = seats
            logs.append((t, rec))
            reqs.append((t, rec))
            if ver == NEW and path == "/v1/holds/{id}/confirm" and rnd.random() < 0.08:
                tok = "tok_test_FAKE_%024x" % rnd.getrandbits(96)
                logs.append((t + timedelta(milliseconds=1), {"level": "DEBUG", "service": "checkout-api", "pod": pod, "version": ver,
                             "msg": f"confirm request headers: {{'Authorization': 'Bearer {tok}', 'X-User-Email': 'customer{rnd.randint(1000, 9999)}@example.com'}}",
                             "trace_id": trace}))
    logs.sort(key=lambda x: x[0])
    return logs, reqs, rnd


def metrics_rows(reqs):
    rows = []
    for m in range(MINUTES):
        t0 = DAY + timedelta(minutes=m)
        t1 = t0 + timedelta(minutes=1)
        sel = [r for t, r in reqs if t0 <= t < t1]
        lats = sorted(r["latency_ms"] for r in sel)
        err = sum(r["status"] >= 500 for r in sel)
        rows.append({
            "minute": t0.strftime("%H:%M"), "requests": len(sel), "rps": round(len(sel) / 60, 2),
            "p50_ms": percentile(lats, 0.50), "p95_ms": percentile(lats, 0.95), "p99_ms": percentile(lats, 0.99),
            "errors_5xx": err, "error_rate": round(err / len(sel), 4) if sel else 0,
            "pods_on_v2.31.0": sum(version_of(p, t0 + timedelta(seconds=30)) == NEW for p in PODS),
        })
    return rows


def alert_time(rows, threshold=1500, window=5):
    run = 0
    for k, r in enumerate(rows):
        run = run + 1 if r["p99_ms"] > threshold else 0
        if run == window:
            return k, r
    raise SystemExit("alert never fires; check generator")


def trace(rnd, slow, trace_id, seats, total_ms):
    """Spans for one confirm request, scaled so the root span equals the logged latency."""
    steps = [("verify_token", "checkout-api", 4.1, {}, False), ("SELECT holds WHERE id = ?", "postgres", 7.8, {"db": "tix"}, False)]
    if slow:
        for k in range(seats):
            steps.append((f"pool.acquire (seat {k + 1})", "checkout-api", rnd.uniform(240, 470), {}, True))
            steps.append((f"SELECT seats WHERE id = ? (seat {k + 1})", "postgres", rnd.uniform(9, 16), {"db": "tix"}, False))
    else:
        steps.append(("pool.acquire", "checkout-api", 0.6, {}, False))
        steps.append(("SELECT seats WHERE id IN (?, ...)", "postgres", 11.9, {"db": "tix", "rows": seats}, False))
    steps += [("UPDATE seats SET status='sold'", "postgres", 9.4, {"db": "tix"}, False),
              ("POST /charge", "payments-api", 118.0, {}, not slow),
              ("COMMIT", "postgres", 3.2, {"db": "tix"}, False)]
    gap, overhead = 0.4, 4.0
    fixed = sum(d for _, _, d, _, adj in steps if not adj) + gap * len(steps) + overhead
    adj = sum(d for _, _, d, _, a in steps if a)
    scale = max(0.1, (total_ms - fixed) / adj)
    sid = lambda: "%016x" % rnd.getrandbits(64)
    root, handler = sid(), sid()
    spans = [{"span_id": root, "parent": None, "service": "gateway", "name": "POST /v1/holds/{id}/confirm", "start_ms": 0.0, "duration_ms": float(total_ms)},
             {"span_id": handler, "parent": root, "service": "checkout-api", "name": "confirm_hold", "start_ms": 2.0, "duration_ms": 0, "version": NEW if slow else OLD}]
    t = 2.5
    for name, svc, d, attrs, a in steps:
        d = d * scale if a else d
        spans.append({"span_id": sid(), "parent": handler, "service": svc, "name": name, "start_ms": round(t, 1), "duration_ms": round(d, 1), **attrs})
        t += d + gap
    spans[1]["duration_ms"] = round(t - 2.0, 1)
    return {"trace_id": trace_id, "spans": spans}


def dashboard(rows, deploy_min, rollback_min, path):
    W, H, L, R, T, B = 1100, 250, 70, 20, 30, 40
    pw, ph = W - L - R, H - T - B
    n = len(rows)
    X = lambda k: L + pw * k / (n - 1)

    def chart(title, key, ymax, unit, color, thresh=None):
        Y = lambda v: T + ph - ph * min(v, ymax) / ymax
        pts = " ".join(f"{X(k):.1f},{Y(r[key]):.1f}" for k, r in enumerate(rows))
        out = [f'<svg viewBox="0 0 {W} {H}" width="100%"><text x="{L}" y="18" class="t">{title}</text>']
        for j in range(5):
            v = ymax * j / 4
            out.append(f'<line x1="{L}" x2="{W - R}" y1="{Y(v):.1f}" y2="{Y(v):.1f}" class="g"/><text x="{L - 6}" y="{Y(v) + 4:.1f}" class="a" text-anchor="end">{v:g}{unit}</text>')
        for k in range(0, n, 10):
            out.append(f'<text x="{X(k):.1f}" y="{H - 14}" class="a" text-anchor="middle">{rows[k]["minute"]}</text>')
        for k, lab in ((deploy_min, f"deploy {NEW}"), (rollback_min, "rollback")):
            out.append(f'<line x1="{X(k):.1f}" x2="{X(k):.1f}" y1="{T}" y2="{T + ph}" class="d"/><text x="{X(k) + 4:.1f}" y="{T + 12}" class="dl">{lab}</text>')
        if thresh is not None:
            out.append(f'<line x1="{L}" x2="{W - R}" y1="{Y(thresh):.1f}" y2="{Y(thresh):.1f}" class="th"/><text x="{W - R}" y="{Y(thresh) - 5:.1f}" class="thl" text-anchor="end">alert threshold {thresh:g}{unit}</text>')
        out.append(f'<polyline points="{pts}" fill="none" stroke="{color}" stroke-width="2.5"/></svg>')
        return "\n".join(out)

    html = f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>checkout-api (synthetic)</title>
<style>
body {{ font: 15px system-ui, sans-serif; margin: 24px; color: #1f2937; background: #f8fafc; }}
.panel {{ background: #fff; border: 1px solid #e5e7eb; border-radius: 8px; padding: 8px 12px; margin-bottom: 14px; }}
.t {{ font: 700 15px system-ui; fill: #1f2937; }} .a {{ font: 12px system-ui; fill: #6b7280; }}
.g {{ stroke: #e5e7eb; }} .d {{ stroke: #7c3aed; stroke-dasharray: 5 4; stroke-width: 2; }} .dl {{ font: 700 12px system-ui; fill: #7c3aed; }}
.th {{ stroke: #dc2626; stroke-dasharray: 2 3; }} .thl {{ font: 12px system-ui; fill: #dc2626; }}
</style></head><body>
<h1>checkout-api · 2026-11-18 · 13:30–15:00 UTC</h1>
<p>Synthetic data for the T7 lab. Per-minute values computed from <code>app.log.jsonl</code>; see <code>metrics.csv</code>.</p>
<div class="panel">{chart("p99 latency (ms) · requests time out at 3000 ms", "p99_ms", 3200, "", "#dc2626", 1500)}</div>
<div class="panel">{chart("p50 latency (ms)", "p50_ms", 800, "", "#2563eb")}</div>
<div class="panel">{chart("5xx error rate (%)", "error_pct", 20, "%", "#d97706")}</div>
<div class="panel">{chart("requests per minute", "requests", 160, "", "#059669")}</div>
</body></html>
"""
    with open(path, "w", encoding="utf-8") as f:
        f.write(html)


def chat(alert_k, rows, fired, path):
    fire = rows[alert_k]["minute"]
    esc = (fired + timedelta(minutes=5, seconds=20)).strftime("%H:%M")
    ack = (fired + timedelta(minutes=6, seconds=3)).strftime("%H:%M")
    lines = f"""# #inc-checkout-latency (exported)

All names, messages, and data are synthetic. Times are UTC, 2026-11-18.

**13:55 dana (db team):** FYI: replica failover drill on tix-db between 14:00 and 14:30. No impact expected on the primary.
**{fire} pagerbot:** :rotating_light: TRIGGERED CheckoutLatencyHigh (checkout-api p99 > 1500 ms for 5 min). Paging primary on-call: jordan. Runbook: runbook.md#checkout-latency-high
**{esc} pagerbot:** No acknowledgment from jordan in 5 min. Escalating to secondary on-call: alex.
**{ack} alex:** ack. Looking.
**14:16 alex:** opened this channel. I'm incident commander until someone else takes it. Dashboard: dashboard.html
**14:17 sam (support):** we're getting tickets about "payment spinner forever" at checkout. 9 so far.
**14:18 alex:** p99 on checkout-api is ~3 s. Error rate up too. Is this the db drill?
**14:19 dana (db team):** drill is on the replica only; primary looks fine to me: CPU 35%, no lock waits. But connections from checkout-api are pegged at the pool max (40/40).
**14:20 jordan:** sorry, phone was on silent. I'm here. Want me to take comms?
**14:20 alex:** yes please. jordan = comms, I stay IC.
**14:21 lee (checkout dev):** we shipped v2.31.0 at 14:02, it changed confirm ("batch seat confirm refactor"). could be related?? I'll look
**14:22 jordan:** Status update posted to status page: "Investigating elevated errors at checkout."
**14:23 sam (support):** customer pasted this from devtools, maybe useful: `Authorization: Bearer tok_test_FAKE_9c1e44aa0d2b7f3e5a6c8d10` and their email customer4417@example.com
**14:24 alex:** @sam please don't paste tokens or customer emails here, this channel is wide. I'll ask security to revoke that token. Deleting the message.
**14:25 lee (checkout dev):** trace for a slow confirm: one SELECT per seat, each one waiting ~300 ms for a pool connection. v2.30.4 did one SELECT for all seats. pretty sure it's the deploy.
**14:26 priya (eng manager):** what's the customer impact? how many failed checkouts?
**14:27 alex:** decision: roll back checkout-api to v2.30.4. lee, go. runbook step 4.
**14:28 lee (checkout dev):** rolling back now.
**14:31 riley:** I think the db drill caused it, failover always causes timeouts. we should tell the db team to stop
**14:32 dana (db team):** drill finished at 14:22 btw. primary was never touched.
**14:34 lee (checkout dev):** rollback complete, all 3 pods on v2.30.4.
**14:36 alex:** p99 back under 300 ms, error rate back to baseline. Marking mitigated at 14:36. Leaving incident open for 15 min to watch.
**14:37 jordan:** Status page: "A fix has been applied and we're monitoring."
**14:41 lee (checkout dev):** also noticed: v2.31.0 logs request headers at DEBUG. That includes bearer tokens and emails. Our logs have them for the last ~30 min.
**14:42 alex:** that's a separate security issue. jordan, please file a ticket for it and loop in security. Not discussing details here.
**14:55 alex:** resolved. Postmortem owner: lee. Follow-ups: (1) fix confirm query + load test, (2) purge leaked headers from logs + rotate tokens, (3) why did the primary page go unacknowledged for 5 min?
"""
    with open(path, "w", encoding="utf-8") as f:
        f.write(lines)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="incident")
    ap.add_argument("--seed", type=int, default=2026)
    a = ap.parse_args()
    os.makedirs(os.path.join(a.out, "traces"), exist_ok=True)
    logs, reqs, rnd = gen(a.seed)
    with open(os.path.join(a.out, "app.log.jsonl"), "w", encoding="utf-8") as f:
        for t, rec in logs:
            f.write(json.dumps({"ts": iso(t), **rec}, separators=(",", ":")) + "\n")
    rows = metrics_rows(reqs)
    with open(os.path.join(a.out, "metrics.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        w.writeheader()
        w.writerows(rows)
    k, r = alert_time(rows)
    fired = at(*map(int, rows[k]["minute"].split(":"))) + timedelta(seconds=59)
    alert = {
        "alert": "CheckoutLatencyHigh", "severity": "page", "service": "checkout-api",
        "condition": "p99_latency_ms > 1500 for 5 consecutive minutes",
        "value_ms": r["p99_ms"], "fired_at": iso(fired),
        "runbook": "runbook.md#checkout-latency-high", "dashboard": "dashboard.html",
        "events": [
            {"at": iso(fired), "type": "triggered"},
            {"at": iso(fired + timedelta(seconds=20)), "type": "notified", "target": "primary: jordan", "via": "push+sms"},
            {"at": iso(fired + timedelta(minutes=5, seconds=20)), "type": "escalated", "target": "secondary: alex", "reason": "no ack in 5m"},
            {"at": iso(fired + timedelta(minutes=6, seconds=3)), "type": "acknowledged", "by": "alex"},
            {"at": iso(at(14, 36, 10)), "type": "resolved", "by": "alex"},
        ],
    }
    with open(os.path.join(a.out, "alert.json"), "w", encoding="utf-8") as f:
        json.dump(alert, f, indent=2)
        f.write("\n")
    slow_req = next(rec for t, rec in reqs if t >= at(14, 15) and rec["version"] == NEW and rec["path"].endswith("confirm") and rec["status"] == 200 and rec.get("seats") == 5)
    fast_req = next(rec for t, rec in reqs if t < at(14, 0) and rec["path"].endswith("confirm") and rec["status"] == 200 and rec.get("seats") == 5 and 150 <= rec["latency_ms"] <= 200)
    trnd = random.Random(a.seed + 1)
    for name, req, slow in (("slow", slow_req, True), ("fast", fast_req, False)):
        with open(os.path.join(a.out, "traces", f"{name}.json"), "w", encoding="utf-8") as f:
            json.dump(trace(trnd, slow, req["trace_id"], req["seats"], req["latency_ms"]), f, indent=2)
            f.write("\n")
    deploy_k = [x["minute"] for x in rows].index("14:02")
    rollback_k = [x["minute"] for x in rows].index("14:30")
    for x in rows:
        x["error_pct"] = x["error_rate"] * 100
    dashboard(rows, deploy_k, rollback_k, os.path.join(a.out, "dashboard.html"))
    chat(k, rows, fired, os.path.join(a.out, "chat.md"))
    rb = os.path.join(os.path.dirname(os.path.abspath(__file__)), "runbook.md")
    if os.path.exists(rb):
        shutil.copy(rb, os.path.join(a.out, "runbook.md"))
    print(f"wrote {a.out}/: {len(logs)} log lines, {len(rows)} metric rows, alert fired {rows[k]['minute']}")


if __name__ == "__main__":
    main()

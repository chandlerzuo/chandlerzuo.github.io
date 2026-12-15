#!/usr/bin/env python3
"""Check your incident facts against the data, and scan your writing for leaks.

    python3 check_incident.py facts incident/                # list the keys and what each means
    python3 check_incident.py facts incident/ my_facts.txt
    python3 check_incident.py facts incident/ - --show      # print the answer key (instructors)
    python3 check_incident.py scan ticket.md status_updates.md summary.md

(`python3 file.py facts ...`: the word after the file name picks the mode.
`jq`-style JSON lines and `HH:MM` UTC times are explained in TASKS.md.)

`facts` recomputes each fact from incident/ (logs, metrics, alert) and compares
it to your `key: value` lines. `scan` flags things that must never go into a
ticket, a status page, or an AI prompt: bearer tokens, API keys, emails.
"""
import csv
import json
import os
import re
import sys
from collections import Counter
from datetime import datetime

KEYS = {
    "impact_start": "HH:MM when the first pod started serving the bad version",
    "alert_fired": "HH:MM the alert fired (alert.json)",
    "acknowledged": "HH:MM a human acknowledged the page",
    "minutes_to_ack": "whole minutes from alert to acknowledgment",
    "escalated": "yes/no: did the page escalate past the primary on-call?",
    "trigger_version": "the version that caused it",
    "worst_endpoint": "the path with the most 5xx responses during the incident",
    "recovered": "HH:MM: first minute after the rollback began with p95 latency under 500 ms (metrics.csv)",
    "failed_requests": "number of 5xx responses from impact_start (inclusive) to recovered (exclusive)",
    "failed_confirms": "how many of those were on the worst endpoint",
    "peak_error_minute": "HH:MM of the minute with the highest error rate",
    "leaked_header_lines": "number of log lines that contain a bearer token",
}


def hhmm(ts):
    return ts[11:16]


def compute(d):
    logs = [json.loads(l) for l in open(os.path.join(d, "app.log.jsonl"), encoding="utf-8")]
    rows = list(csv.DictReader(open(os.path.join(d, "metrics.csv"), encoding="utf-8")))
    alert = json.load(open(os.path.join(d, "alert.json"), encoding="utf-8"))
    deploys = [l for l in logs if l["msg"].startswith("deploy: now serving")]
    rollbacks = [l for l in logs if l["msg"].startswith("deploy: rolled back")]
    start = min(l["ts"] for l in deploys)
    bad = deploys[0]["msg"].split()[3]
    ev = {e["type"]: e for e in alert["events"]}
    fired = datetime.fromisoformat(alert["fired_at"].replace("Z", "+00:00"))
    ack = datetime.fromisoformat(ev["acknowledged"]["at"].replace("Z", "+00:00"))
    rb = hhmm(min(l["ts"] for l in rollbacks))
    recovered = next(r["minute"] for r in rows if r["minute"] >= rb and int(r["p95_ms"]) < 500)
    window = [l for l in logs if "status" in l and hhmm(start) <= hhmm(l["ts"]) < recovered]
    fails = [l for l in window if l["status"] >= 500]
    worst = Counter(l["path"] for l in fails).most_common(1)[0][0]
    peak = max(rows, key=lambda r: float(r["error_rate"]))["minute"]
    return {
        "impact_start": hhmm(start),
        "alert_fired": hhmm(alert["fired_at"]),
        "acknowledged": hhmm(ev["acknowledged"]["at"]),
        "minutes_to_ack": str(int((ack - fired).total_seconds() // 60)),
        "escalated": "yes" if "escalated" in ev else "no",
        "trigger_version": bad,
        "worst_endpoint": worst,
        "recovered": recovered,
        "failed_requests": str(len(fails)),
        "failed_confirms": str(sum(l["path"] == worst for l in fails)),
        "peak_error_minute": peak,
        "leaked_header_lines": str(sum("Bearer " in l["msg"] for l in logs)),
    }


def norm(k, v):
    v = v.strip().strip("`\"'").lower()
    if k == "trigger_version":
        v = v.lstrip("v")
    if k in ("impact_start", "alert_fired", "acknowledged", "recovered", "peak_error_minute"):
        m = re.search(r"(\d{1,2}):(\d{2})", v)
        v = f"{int(m.group(1)):02d}:{m.group(2)}" if m else v
    if k in ("failed_requests", "failed_confirms", "leaked_header_lines", "minutes_to_ack"):
        m = re.search(r"\d+", v.replace(",", ""))
        v = m.group(0) if m else v
    return v


def facts(d, answers, show):
    key = compute(d)
    if show:
        for k, v in key.items():
            print(f"{k}: {v}")
        return 0
    mine = {}
    for line in open(answers, encoding="utf-8"):
        if ":" in line and not line.lstrip().startswith("#"):
            k, v = line.split(":", 1)
            mine[k.strip()] = v
    score = 0
    for k, desc in KEYS.items():
        if k not in mine:
            print(f"MISSING {k:<20} ({desc})")
            continue
        ok = norm(k, mine[k]) == norm(k, key[k])
        score += ok
        print(f"{'OK     ' if ok else 'WRONG  '} {k:<20} you: {mine[k].strip()}")
    print(f"\n{score}/{len(KEYS)} correct")
    return 0 if score == len(KEYS) else 1


PATTERNS = [
    ("bearer token", re.compile(r"Bearer\s+[A-Za-z0-9._~+/=-]{8,}")),
    ("token-like string", re.compile(r"\btok_[A-Za-z0-9_]{8,}")),
    ("API key", re.compile(r"\b(sk|pk|api|key)_[A-Za-z0-9]{16,}\b", re.I)),
    ("email address", re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")),
    ("private key", re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----")),
    ("password assignment", re.compile(r"(password|passwd|secret)\s*[:=]\s*\S+", re.I)),
]


def scan(paths):
    hits = 0
    for p in paths:
        for n, line in enumerate(open(p, encoding="utf-8"), 1):
            for name, rx in PATTERNS:
                for m in rx.finditer(line):
                    hits += 1
                    shown = m.group(0)
                    shown = shown[:10] + "…" if len(shown) > 12 else shown
                    print(f"{p}:{n}: {name}: {shown}")
    print(f"\n{hits} finding(s)" + ("" if hits else ": clean"))
    return 1 if hits else 0


def main():
    a = sys.argv[1:]
    if len(a) == 2 and a[0] == "facts":
        for k, desc in KEYS.items():
            print(f"{k:<20} {desc}")
        sys.exit(0)
    if len(a) >= 3 and a[0] == "facts":
        sys.exit(facts(a[1], a[2], "--show" in a))
    if len(a) >= 2 and a[0] == "scan":
        sys.exit(scan(a[1:]))
    print(__doc__)
    sys.exit(2)


if __name__ == "__main__":
    main()

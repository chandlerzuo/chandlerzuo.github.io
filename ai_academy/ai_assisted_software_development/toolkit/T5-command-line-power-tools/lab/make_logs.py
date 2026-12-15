#!/usr/bin/env python3
"""Generate a synthetic JSON-lines application log for the T5 lab.

    python3 make_logs.py              # writes app.log.jsonl (12,000 lines)
    python3 make_logs.py --lines 5000 --seed 7 --out small.jsonl

Everything here is synthetic. The same seed always produces the same file, so
answers can be checked with check_answers.py.
"""
import argparse
import json
import random
from datetime import datetime, timedelta, timezone

ROUTES = [
    ("GET", "/v1/events", 0.30, 40),
    ("GET", "/v1/events/{id}/seats", 0.25, 60),
    ("POST", "/v1/holds", 0.18, 90),
    ("POST", "/v1/holds/{id}/confirm", 0.10, 140),
    ("DELETE", "/v1/holds/{id}", 0.05, 35),
    ("POST", "/v1/login", 0.08, 120),
    ("GET", "/healthz", 0.04, 2),
]
SERVICES = ["api-1", "api-2", "api-3"]


def pick_route(rng):
    r, acc = rng.random(), 0.0
    for method, path, w, base in ROUTES:
        acc += w
        if r <= acc:
            return method, path, base
    return ROUTES[0][0], ROUTES[0][1], ROUTES[0][3]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--lines", type=int, default=12000)
    ap.add_argument("--seed", type=int, default=2026)
    ap.add_argument("--out", default="app.log.jsonl")
    a = ap.parse_args()
    rng = random.Random(a.seed)
    t = datetime(2026, 3, 14, 9, 0, 0, tzinfo=timezone.utc)
    # An incident: api-2 has a slow, failing database from 11:20 to 11:45.
    inc_start = datetime(2026, 3, 14, 11, 20, tzinfo=timezone.utc)
    inc_end = datetime(2026, 3, 14, 11, 45, tzinfo=timezone.utc)
    users = [f"u{n:04d}" for n in range(1, 801)]
    bot = "u0666"  # one user hammers POST /v1/holds and gets rate limited
    with open(a.out, "w", encoding="utf-8") as f:
        for k in range(a.lines):
            t += timedelta(milliseconds=rng.randint(300, 1500))
            method, path, base = pick_route(rng)
            svc = rng.choice(SERVICES)
            user = rng.choice(users)
            if rng.random() < 0.03:
                user, method, path, base = bot, "POST", "/v1/holds", 90
            latency = max(1, int(rng.lognormvariate(0, 0.45) * base))
            status, level, msg = 200, "INFO", "ok"
            if method == "POST" and path == "/v1/holds" and status == 200:
                status = 201
            in_incident = inc_start <= t < inc_end and svc == "api-2" and path != "/healthz"
            if in_incident:
                latency = int(latency * rng.uniform(8, 25))
                if rng.random() < 0.45:
                    status, level, msg = 503, "ERROR", "db timeout after 3000ms"
                    latency = max(latency, 3000)
            elif user == bot and rng.random() < 0.8:
                status, level, msg = 429, "WARN", "rate limited"
            elif path == "/v1/holds" and rng.random() < 0.04:
                status, level, msg = 409, "WARN", "seat unavailable"
            elif path == "/v1/login" and rng.random() < 0.06:
                status, level, msg = 401, "WARN", "bad credentials"
            elif rng.random() < 0.004:
                status, level, msg = 500, "ERROR", "unhandled KeyError: 'seat_id'"
            rec = {
                "ts": t.strftime("%Y-%m-%dT%H:%M:%S.") + f"{t.microsecond // 1000:03d}Z",
                "level": level,
                "service": svc,
                "method": method,
                "path": path,
                "status": status,
                "latency_ms": latency,
                "user": user,
                "request_id": f"req-{rng.getrandbits(40):010x}",
                "msg": msg,
            }
            f.write(json.dumps(rec, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    main()

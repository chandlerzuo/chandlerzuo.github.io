#!/usr/bin/env python3
"""Check your answers to questions.md against the log.

    python3 check_answers.py app.log.jsonl my_answers.txt
    python3 check_answers.py app.log.jsonl - --show      # instructors: print the key

my_answers.txt has one line per question, like:
    1: 294
    5: /v1/holds, /v1/events, /v1/login

The checker recomputes every answer from the log in Python, so it works for any
--seed or --lines you generated. Reading this file is allowed, but try the
command line first: the point is to practice pipelines, not to read Python.
"""
import json
import re
import statistics
import sys
from collections import Counter


def load(path):
    with open(path, encoding="utf-8") as f:
        return [json.loads(line) for line in f if line.strip()]


def expected(recs):
    ans = {}
    ans[1] = str(sum(r["level"] == "ERROR" for r in recs))
    c503 = Counter(r["service"] for r in recs if r["status"] == 503)
    ans[2] = c503.most_common(1)[0][0] if c503 else "none"
    first = next((r["ts"] for r in recs if r["status"] == 503), None)
    ans[3] = first[11:16] if first else "none"
    c429 = Counter(r["user"] for r in recs if r["status"] == 429)
    u, n = c429.most_common(1)[0]
    ans[4] = f"{u} {n}"
    c5xx = Counter(r["path"] for r in recs if r["status"] >= 500)
    ans[5] = ", ".join(p for p, _ in c5xx.most_common(3))
    top = max(recs, key=lambda r: r["latency_ms"])
    ans[6] = f"{top['latency_ms']} {top['request_id']}"
    ans[7] = str(len({r["user"] for r in recs}))
    ev = sorted(r["latency_ms"] for r in recs if r["method"] == "GET" and r["path"] == "/v1/events")
    ans[8] = str(ev[(len(ev) - 1) // 2])  # lower median: the value at position ceil(n/2)
    msgs = Counter(r["msg"] for r in recs if r["status"] == 500)
    ans[9] = f"{sum(msgs.values())} {msgs.most_common(1)[0][0] if msgs else ''}".strip()
    hours = Counter(r["ts"][11:13] for r in recs)
    ans[10] = ", ".join(f"{h} {hours[h]}" for h in sorted(hours))
    hit = recs[len(recs) // 2]  # line number len/2 + 1 (6001 for the default log)
    ans[11] = f"{hit['method']} {hit['path']} {hit['status']}"
    win = [r for r in recs if r["service"] == "api-2" and "11:20" <= r["ts"][11:16] < "11:45"]
    bad = sum(r["status"] >= 500 for r in win)
    ans[12] = f"{100 * bad / len(win):.0f}%" if win else "none"
    return ans


def norm(s):
    s = s.strip().lower().replace("'", "").replace('"', "")
    s = re.sub(r"[,\s]+", " ", s)
    return s


def main():
    if len(sys.argv) != 3:
        print(__doc__)
        sys.exit(2)
    recs = load(sys.argv[1])
    ans = expected(recs)
    mine = {}
    with open(sys.argv[2], encoding="utf-8") as f:
        for line in f:
            m = re.match(r"\s*(\d+)\s*[:.)]\s*(.*)", line)
            if m:
                mine[int(m.group(1))] = m.group(2)
    score = 0
    for q in sorted(ans):
        got = mine.get(q)
        ok = got is not None and norm(got) == norm(ans[q])
        score += ok
        status = "ok  " if ok else ("miss" if got is None else "WRONG")
        print(f"Q{q:>2} {status}  {'' if ok or got is None else '(you said: ' + got.strip() + ')'}")
    print(f"\n{score}/{len(ans)} correct.")


if __name__ == "__main__":
    if len(sys.argv) == 4 and sys.argv[3] == "--show":
        recs = load(sys.argv[1])
        a = expected(recs)
        for q in sorted(a):
            print(f"{q}: {a[q]}")
        sys.exit(0)
    main()

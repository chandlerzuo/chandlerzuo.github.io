#!/usr/bin/env python3
"""Static checks for the T6 lab compose.yaml. No Docker or PyYAML needed.

    python3 check_compose.py compose.yaml

Understands only the simple block-style YAML used in this lab (no anchors,
no flow maps for services). When Docker is available, also run
`docker compose config` to see the fully resolved file.
"""
import re
import sys


def services(text):
    """Return {service: [(lineno, indent, stripped_line), ...]} for top-level `services:`."""
    out, cur, in_services, svc_indent = {}, None, False, None
    for n, raw in enumerate(text.splitlines(), 1):
        if not raw.strip() or raw.lstrip().startswith("#"):
            continue
        indent = len(raw) - len(raw.lstrip())
        line = raw.split(" #")[0].rstrip().strip()
        if indent == 0:
            in_services = line == "services:"
            cur = None
            continue
        if not in_services:
            continue
        if svc_indent is None:
            svc_indent = indent
        if indent == svc_indent and line.endswith(":"):
            cur = line[:-1]
            out[cur] = []
        elif cur:
            out[cur].append((n, indent, line))
    return out


def block(lines, key):
    """Lines nested under `key:` (first occurrence) in a service."""
    for i, (n, ind, l) in enumerate(lines):
        if l == f"{key}:" or l.startswith(f"{key}:"):
            body = []
            for n2, ind2, l2 in lines[i + 1:]:
                if ind2 <= ind:
                    break
                body.append((n2, ind2, l2))
            return n, l, body
    return None


def check(path):
    text = open(path, encoding="utf-8").read()
    svcs = services(text)
    res = []
    add = lambda s, r, m: res.append((s, r, m))
    if not svcs:
        add("FAIL", "parse", "no services found")
        return res

    for name, lines in svcs.items():
        p = block(lines, "ports")
        if p:
            for n, _, l in p[2]:
                spec = l.lstrip("- ").strip().strip("\"'")
                if spec.startswith("127.0.0.1:") or spec.startswith("localhost:"):
                    add("PASS", "ports", f"{name} line {n}: {spec} is reachable only from this machine")
                else:
                    add("FAIL", "ports", f"{name} line {n}: '{spec}' publishes on every interface (0.0.0.0); use 127.0.0.1:{spec}")
        for n, _, l in lines:
            m = re.match(r"-?\s*([A-Z_]*(PASSWORD|SECRET|TOKEN|KEY)[A-Z_]*)\s*[:=]\s*(.+)", l)
            if m and not m.group(3).strip().strip("\"'").startswith("${"):
                add("FAIL", "secrets", f"{name} line {n}: {m.group(1)} is hard-coded; read it from .env with ${{{m.group(1)}}}")
            img = re.match(r"image:\s*(\S+)", l)
            if img and (":" not in img.group(1).split("/")[-1] or img.group(1).endswith(":latest")):
                add("FAIL", "image-tag", f"{name} line {n}: '{img.group(1)}' is unpinned; use a version tag")

    healthy = {s for s, lines in svcs.items() if block(lines, "healthcheck")}
    for name, lines in svcs.items():
        d = block(lines, "depends_on")
        if not d:
            continue
        n, _, body = d
        conds = {}
        current = None
        for n2, _, l in body:
            if l.startswith("- "):
                conds[l[2:].strip()] = None
            elif l.endswith(":") and "condition" not in l:
                current = l[:-1]
                conds[current] = None
            elif l.startswith("condition:") and current:
                conds[current] = l.split(":", 1)[1].strip()
        for dep, cond in conds.items():
            if cond == "service_healthy":
                if dep in healthy:
                    add("PASS", "startup", f"{name} waits for {dep} to be healthy")
                else:
                    add("FAIL", "startup", f"{name} waits for {dep} to be healthy, but {dep} has no healthcheck")
            else:
                add("FAIL", "startup", f"{name} line {n}: depends_on {dep} without 'condition: service_healthy' only waits for the container to start")

    for name, lines in svcs.items():
        img = next((l for _, _, l in lines if l.startswith("image:")), "")
        if re.search(r"postgres|mysql|mariadb|mongo", img):
            v = block(lines, "volumes")
            named = v and any(re.match(r"-\s*[A-Za-z0-9_-]+:/", l) for _, _, l in v[2])
            if named:
                add("PASS", "volumes", f"{name}: data is on a named volume and outlives the container")
            else:
                add("FAIL", "volumes", f"{name}: no named volume, so the database is deleted with the container")
        if re.search(r"redis|postgres", img) and name not in healthy:
            add("FAIL", "healthcheck", f"{name}: no healthcheck (e.g. redis-cli ping / pg_isready)")
    return res


def main():
    if len(sys.argv) != 2:
        print(__doc__)
        sys.exit(2)
    res = check(sys.argv[1])
    for s, r, m in res:
        print(f"{s:<5} {r:<12} {m}")
    fails = sum(s == "FAIL" for s, _, _ in res)
    print(f"\n{fails} fail")
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()

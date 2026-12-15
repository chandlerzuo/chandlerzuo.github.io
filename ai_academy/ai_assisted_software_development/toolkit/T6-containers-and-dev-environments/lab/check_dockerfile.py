#!/usr/bin/env python3
"""Static checks for the T6 lab Dockerfile. No Docker needed.

    python3 check_dockerfile.py Dockerfile
    python3 check_dockerfile.py Dockerfile.bloated     # see everything that's wrong

Each rule prints PASS, FAIL, or WARN. Exit code is 1 if any rule FAILs.
These are heuristics, not a full parser: they catch the common mistakes AI
assistants make, and passing them is necessary but not sufficient.
"""
import os
import re
import sys

SECRET_NAME = re.compile(r"(SECRET|PASSWORD|PASSWD|TOKEN|API_?KEY|PRIVATE_?KEY)", re.I)
DEV_TOOLS = ("vim", "nano", "git", "build-essential", "gcc", "openssh")


def instructions(text):
    """Yield (lineno, KEYWORD, args) with backslash continuations joined."""
    buf, start = "", None
    for n, raw in enumerate(text.splitlines(), 1):
        line = raw.rstrip()
        if not buf and (not line.strip() or line.lstrip().startswith("#")):
            continue
        if start is None:
            start = n
        if line.endswith("\\"):
            buf += line[:-1] + " "
            continue
        buf += line
        kw, _, args = buf.strip().partition(" ")
        yield start, kw.upper(), args.strip()
        buf, start = "", None


def check(path):
    text = open(path, encoding="utf-8").read()
    ins = list(instructions(text))
    results = []

    def add(status, rule, msg):
        results.append((status, rule, msg))

    froms = [(n, a) for n, k, a in ins if k == "FROM"]
    if not froms:
        add("FAIL", "base-image", "no FROM instruction")
    for n, a in froms:
        image = a.split()[0]
        tag = image.split("@")[0].rsplit(":", 1)[1] if ":" in image.split("/")[-1] else None
        if "@sha256:" in image:
            add("PASS", "base-image", f"line {n}: pinned by digest")
        elif tag is None or tag == "latest":
            add("FAIL", "base-image", f"line {n}: '{image}' is unpinned (no tag, or 'latest'); pin a version like python:3.12-slim")
        else:
            add("PASS", "base-image", f"line {n}: tag '{tag}' is pinned")
        if not re.search(r"(slim|alpine|distroless|minimal)", image) and "@sha256:" not in image:
            add("WARN", "image-size", f"line {n}: '{image}' is a full image; a -slim variant is usually 5-10x smaller")

    users = [(n, a.split()[0]) for n, k, a in ins if k == "USER"]
    if not users:
        add("FAIL", "non-root", "no USER instruction: the app runs as root inside the container")
    elif users[-1][1] in ("root", "0", "0:0"):
        add("FAIL", "non-root", f"line {users[-1][0]}: final USER is root")
    else:
        add("PASS", "non-root", f"line {users[-1][0]}: runs as '{users[-1][1]}'")

    copies = [(n, a) for n, k, a in ins if k in ("COPY", "ADD")]
    manifest = next((n for n, a in copies if re.search(r"requirements[^ ]*\.txt|pyproject\.toml|package(-lock)?\.json|poetry\.lock|uv\.lock", a)), None)
    broad = next((n for n, a in copies if re.match(r"(--\S+\s+)*\.\s+", a + " ")), None)
    if broad is None:
        add("PASS", "layer-order", "no 'COPY . .' found")
    elif manifest is not None and manifest < broad:
        add("PASS", "layer-order", f"dependency manifest copied (line {manifest}) before the source (line {broad})")
    else:
        add("FAIL", "layer-order", f"line {broad}: 'COPY . .' comes before dependencies are installed, so any code change re-runs the install")

    for n, k, a in ins:
        if k in ("ENV", "ARG"):
            for m in re.finditer(r"([A-Za-z_][A-Za-z0-9_]*)\s*=", a):
                if SECRET_NAME.search(m.group(1)):
                    add("FAIL", "secrets", f"line {n}: {k} {m.group(1)} bakes a secret into the image; pass it at run time (env_file / secrets)")
            if k == "ENV" and "=" not in a and SECRET_NAME.search(a.split()[0] if a else ""):
                add("FAIL", "secrets", f"line {n}: ENV {a.split()[0]} bakes a secret into the image")
        if k == "ADD" and re.search(r"https?://", a):
            add("WARN", "add-url", f"line {n}: ADD from a URL downloads unverified content; use curl + checksum, or COPY")

    runs = [(n, a) for n, k, a in ins if k == "RUN"]
    for n, a in runs:
        if "apt-get install" in a:
            if "apt-get update" not in a:
                add("FAIL", "apt", f"line {n}: 'apt-get install' without 'apt-get update' in the same RUN (a stale cached update layer gets reused)")
            if "--no-install-recommends" not in a:
                add("WARN", "apt", f"line {n}: add --no-install-recommends")
            if "rm -rf /var/lib/apt/lists" not in a:
                add("WARN", "apt", f"line {n}: remove /var/lib/apt/lists/* in the same RUN to keep the layer small")
            tools = [t for t in DEV_TOOLS if re.search(rf"(^|\s){re.escape(t)}(\s|$)", a)]
            if tools:
                add("WARN", "dev-tools", f"line {n}: {', '.join(tools)} in a runtime image adds size and attack surface")
        if re.search(r"pip3? install", a) and "--no-cache-dir" not in a:
            add("WARN", "pip-cache", f"line {n}: pip install without --no-cache-dir keeps the download cache in the image")
    lone_updates = [n for n, a in runs if a.strip() == "apt-get update"]
    for n in lone_updates:
        add("FAIL", "apt", f"line {n}: 'apt-get update' alone in its own RUN gets cached and goes stale")

    cmds = [(n, a) for n, k, a in ins if k in ("CMD", "ENTRYPOINT")]
    if not cmds:
        add("FAIL", "cmd", "no CMD or ENTRYPOINT")
    else:
        n, a = cmds[-1]
        if a.startswith("["):
            add("PASS", "cmd", f"line {n}: exec form, so the app is PID 1 and receives SIGTERM")
        else:
            add("FAIL", "cmd", f"line {n}: shell form ('CMD python ...') runs under /bin/sh, which doesn't forward SIGTERM; use CMD [\"python\", ...]")

    di = os.path.join(os.path.dirname(os.path.abspath(path)), ".dockerignore")
    if not os.path.exists(di):
        add("FAIL", "dockerignore", "no .dockerignore next to the Dockerfile: .env, .git, and caches get copied into the image")
    else:
        lines = {l.strip().rstrip("/") for l in open(di, encoding="utf-8") if l.strip() and not l.startswith("#")}
        missing = [x for x in (".env", ".git") if x not in lines]
        if missing:
            add("FAIL", "dockerignore", f".dockerignore doesn't exclude {', '.join(missing)}")
        else:
            add("PASS", "dockerignore", ".dockerignore excludes .env and .git")

    if not any(k == "HEALTHCHECK" for _, k, _ in ins):
        add("WARN", "healthcheck", "no HEALTHCHECK (fine if compose defines one)")
    return results


def main():
    if len(sys.argv) != 2:
        print(__doc__)
        sys.exit(2)
    results = check(sys.argv[1])
    for status, rule, msg in results:
        print(f"{status:<5} {rule:<13} {msg}")
    fails = sum(s == "FAIL" for s, _, _ in results)
    warns = sum(s == "WARN" for s, _, _ in results)
    print(f"\n{fails} fail, {warns} warn")
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()

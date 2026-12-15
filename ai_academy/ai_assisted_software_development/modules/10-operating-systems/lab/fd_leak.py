"""Deliberately leaks file descriptors, for Lab 10.2.

Run with a low limit so it fails quickly:
    ulimit -n 256
    python fd_leak.py

While it pauses, inspect it from another terminal:
    lsof -p <pid> | wc -l

This file is intentionally buggy. Your job is to diagnose and fix it.

Terms: a file descriptor (fd) is the small number the operating system gives a
process for each open file; every process may hold only a limited number
(`ulimit -n` sets and shows that limit in your shell). `lsof -p <pid>` lists
the files a process has open, and `wc -l` counts lines, so the pipeline above
counts them. PID is the process ID, the number identifying a running program.
"""

import os
import tempfile
import time

workdir = tempfile.mkdtemp(prefix="fdleak-")
print(f"pid={os.getpid()} writing to {workdir}", flush=True)

handles = []  # keeping references prevents the garbage collector (which frees unused objects) from closing them

for i in range(100_000):
    path = os.path.join(workdir, f"record-{i}.txt")
    f = open(path, "w", encoding="utf-8")  # BUG: never closed
    f.write(f"record {i}\n")
    handles.append(f)
    if i % 50 == 0:
        print(f"opened {i + 1} files; sleeping 2s so you can inspect", flush=True)
        time.sleep(2)

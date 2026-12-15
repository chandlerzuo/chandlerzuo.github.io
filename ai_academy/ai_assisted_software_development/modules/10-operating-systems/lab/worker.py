"""A minimal worker with graceful shutdown, for Lab 10.1.

Run:   python worker.py
Stop:  Ctrl-C (SIGINT), `kill <pid>` (SIGTERM), or `kill -9 <pid>` (SIGKILL)

On SIGINT/SIGTERM the worker finishes the current job, takes no new jobs,
and exits 0. SIGKILL cannot be caught: the current job is simply lost.

Terms: a signal is a short message the operating system sends to a running
program. SIGINT is Ctrl-C, SIGTERM is a polite "please stop" (what `kill <pid>`
sends), and SIGKILL is a forced stop. PID is the process ID. A handler is a
function you register to run when a signal arrives. "Exits 0" means the program
reports success to whoever started it (nonzero would mean failure).
"""

import os
import signal
import sys
import time

shutting_down = False  # set to True by the signal handler; the main loop checks it


def request_shutdown(signum, frame):
    global shutting_down
    name = signal.Signals(signum).name
    print(f"[worker] received {name}; finishing current job, then exiting", file=sys.stderr, flush=True)
    shutting_down = True


# Register request_shutdown as the handler for these two signals.
signal.signal(signal.SIGTERM, request_shutdown)
signal.signal(signal.SIGINT, request_shutdown)


def process(job_id):
    # Simulate a job that takes 3 seconds and must not be interrupted halfway.
    print(f"[worker] job {job_id}: started", flush=True)
    for step in range(3):
        time.sleep(1)
        print(f"[worker] job {job_id}: step {step + 1}/3", flush=True)
    print(f"[worker] job {job_id}: done", flush=True)


def main():
    print(f"[worker] pid={os.getpid()}", flush=True)
    job_id = 0
    while not shutting_down:
        job_id += 1
        process(job_id)
    print("[worker] shut down cleanly", file=sys.stderr, flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())

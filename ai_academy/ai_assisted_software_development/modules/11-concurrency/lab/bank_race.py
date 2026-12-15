"""A check-then-act race condition, for Lab 11.1.

50 threads each try to withdraw $10 from an account holding $100.
Correct behavior: exactly 10 withdrawals succeed and the balance ends at 0.

RACE_WINDOW simulates the delay between the check and the act (in real systems:
a database round trip, a log call, an HTTP request). Setting it to 0 makes the
race rarer, but it does NOT remove the bug.

This file is intentionally buggy. Your job is to fix withdraw().

Terms: a thread is an independent line of execution inside one program; the
50 threads here all share the same Account object. A race condition means the
result depends on exact timing. A lock (threading.Lock) lets only one thread
at a time run a protected block, the "critical section". A barrier makes every
thread wait until all have arrived, so they start together. An invariant is a
fact that must always hold (here: balance never negative, at most 10 successes).
"""

import threading
import time

RACE_WINDOW = 0.001  # seconds between check and act
THREADS = 50
AMOUNT = 10
START_BALANCE = 100


class Account:
    def __init__(self, balance):
        self.balance = balance


def withdraw(account, amount):
    if account.balance >= amount:          # check
        time.sleep(RACE_WINDOW)            # other threads can run here
        account.balance -= amount          # act
        return True
    return False


def main():
    account = Account(START_BALANCE)
    successes = []
    barrier = threading.Barrier(THREADS)   # start all threads at the same moment

    def worker():
        barrier.wait()
        if withdraw(account, AMOUNT):
            successes.append(1)            # list.append is atomic in CPython

    threads = [threading.Thread(target=worker) for _ in range(THREADS)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()

    ok = account.balance >= 0 and len(successes) == START_BALANCE // AMOUNT
    print(f"successful withdrawals: {len(successes)}  final balance: {account.balance}  "
          f"invariant {'HOLDS' if ok else 'VIOLATED'}")


if __name__ == "__main__":
    main()

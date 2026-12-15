"""A lock-ordering deadlock, for Lab 11.2.

Two threads transfer money in opposite directions between the same two accounts.
Each locks the source account first, then the destination. Run it: it will hang.

This file is intentionally buggy. Your job is to fix transfer().

Terms: a lock lets only one thread at a time use a resource; "with lock:" takes
the lock and releases it at the end of the block. A deadlock is when threads
each hold one lock and wait forever for the other's. A daemon thread is a
background thread that does not stop the program from exiting, and join(timeout=5)
waits up to 5 seconds for a thread to finish (this is the "watchdog").
"""

import threading
import time


class Account:
    def __init__(self, account_id, balance):
        self.id = account_id
        self.balance = balance
        self.lock = threading.Lock()


def transfer(src, dst, amount):
    with src.lock:
        time.sleep(0.01)          # widen the window so the deadlock happens reliably
        with dst.lock:
            src.balance -= amount
            dst.balance += amount


def main():
    a = Account(1, 1000)
    b = Account(2, 1000)

    def many(src, dst):
        for _ in range(100):
            transfer(src, dst, 1)

    t1 = threading.Thread(target=many, args=(a, b), daemon=True)
    t2 = threading.Thread(target=many, args=(b, a), daemon=True)
    t1.start()
    t2.start()
    t1.join(timeout=5)
    t2.join(timeout=5)

    if t1.is_alive() or t2.is_alive():
        print("DEADLOCK: threads still waiting after 5 seconds")
    else:
        total = a.balance + b.balance
        print(f"done. balances a={a.balance} b={b.balance} total={total} "
              f"(invariant total == 2000: {'HOLDS' if total == 2000 else 'VIOLATED'})")


if __name__ == "__main__":
    main()

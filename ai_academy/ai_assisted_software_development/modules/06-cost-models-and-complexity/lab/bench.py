"""Benchmark harness for Lab 6.1.

Usage:
    python bench.py

Edit IMPLEMENTATIONS to add the functions you want to compare.
Requires matplotlib for the plot (uv add matplotlib); timings print without it.
"""

import math
import random
import timeit


def count_repeated_example(nums):
    """Reference implementation (Counter-style). Replace or add your own."""
    counts = {}
    for x in nums:
        counts[x] = counts.get(x, 0) + 1
    return sum(1 for c in counts.values() if c > 1)


IMPLEMENTATIONS = {
    "dict": count_repeated_example,
    # "nested_loops": count_repeated_nested,
    # "sorted": count_repeated_sorted,
}

SIZES = [1_000 * 2**k for k in range(7)]  # 1k .. 64k
TIME_LIMIT_S = 10.0


def make_input(n, seed=0):
    rng = random.Random(seed)
    # values drawn from a range of n/2 so many values repeat
    return [rng.randrange(max(1, n // 2)) for _ in range(n)]


def measure(fn, data, repeat=3):
    return min(timeit.repeat(lambda: fn(data), number=1, repeat=repeat))


def main():
    results = {}
    for name, fn in IMPLEMENTATIONS.items():
        results[name] = []
        for n in SIZES:
            data = make_input(n)
            t = measure(fn, data)
            results[name].append((n, t))
            print(f"{name:>14}  n={n:>7}  t={t:.5f}s")
            if t > TIME_LIMIT_S:
                print(f"{name:>14}  stopping: exceeded {TIME_LIMIT_S}s")
                break

    # Estimate slope on log-log axes from the last two points.
    for name, pts in results.items():
        if len(pts) >= 2:
            (n1, t1), (n2, t2) = pts[-2], pts[-1]
            if t1 > 0 and t2 > 0:
                k = (math.log(t2) - math.log(t1)) / (math.log(n2) - math.log(n1))
                print(f"{name:>14}  estimated exponent k ~= {k:.2f}")

    try:
        import matplotlib.pyplot as plt
    except ImportError:
        print("matplotlib not installed; skipping plot")
        return
    for name, pts in results.items():
        ns, ts = zip(*pts)
        plt.loglog(ns, ts, marker="o", label=name)
    plt.xlabel("n (input size)")
    plt.ylabel("time (s)")
    plt.legend()
    plt.grid(True, which="both", alpha=0.3)
    plt.savefig("bench.png", dpi=150)
    print("saved bench.png")


if __name__ == "__main__":
    main()

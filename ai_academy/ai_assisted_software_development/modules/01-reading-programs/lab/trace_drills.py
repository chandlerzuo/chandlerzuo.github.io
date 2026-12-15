"""Predict-then-run tracing drills (Lab 1.1).

For each drill: read the code, write your predicted output on paper,
THEN run this file and compare:

    python3 trace_drills.py          # run all drills
    python3 trace_drills.py 4        # run only drill 4

(`python3` starts Python; the rest is the file name, plus an optional drill
number. Each drill is a small function: a named block of code that runs when
called.)

Do not run it before predicting. Being surprised is the point.
"""
import sys   # gives access to the words typed after the file name (sys.argv)


def drill_1():
    x = 7
    y = x
    x = x + 3
    print(x, y)


def drill_2():
    print(7 / 2, 7 // 2, 7 % 2, -7 // 2)


def drill_3():
    total = 0
    for i in range(1, 5):
        total = total + i
    print(total, i)


def drill_4():
    a = [1, 2, 3]
    b = a
    b.append(4)
    c = a[:]
    c.append(5)
    print(a, b, c)


def drill_5():
    def add_item(item, bucket=[]):   # bucket=[] means "use [] if none is given"
        bucket.append(item)
        return bucket

    print(add_item("x"))
    print(add_item("y"))


def drill_6():
    word = "banana"
    print(word[1], word[-1], word[1:4], len(word))


def drill_7():
    counts = {}
    for ch in "hello":
        counts[ch] = counts.get(ch, 0) + 1
    print(counts)


def drill_8():
    def f(n):
        if n <= 1:
            return 1
        return n * f(n - 1)

    print(f(5), f(0))


def drill_9():
    n = 10
    steps = 0
    while n != 1:
        if n % 2 == 0:
            n = n // 2
        else:
            n = 3 * n + 1
        steps += 1
    print(steps)


def drill_10():
    print(0.1 + 0.2 == 0.3, round(0.1 + 0.2, 2) == 0.3)


def drill_11():
    def describe(x):
        if x > 0:
            return "positive"
        elif x > 10:
            return "big"
        print("checked")

    print(describe(50))
    print(describe(-1))


def drill_12():
    nums = [3, 1, 2]
    result = nums.sort()
    print(result, nums, sorted([3, 1, 2], reverse=True))


DRILLS = [drill_1, drill_2, drill_3, drill_4, drill_5, drill_6,
          drill_7, drill_8, drill_9, drill_10, drill_11, drill_12]

if __name__ == "__main__":   # true only when you run this file directly
    chosen = [int(a) for a in sys.argv[1:]] or range(1, len(DRILLS) + 1)
    for k in chosen:
        print(f"--- drill {k} ---")
        DRILLS[k - 1]()

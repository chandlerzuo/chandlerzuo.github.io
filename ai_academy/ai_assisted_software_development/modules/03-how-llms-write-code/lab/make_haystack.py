"""Generate a long Python file with one important rule buried inside it (Lab 3.3).

    python3 make_haystack.py 300 0.5 > haystack.py

Arguments: number of filler functions, and where to bury the rule
(0.0 = top of file, 0.5 = middle, 1.0 = bottom).

The `>` in the command above saves the printed output into a file. The filler
functions are meaningless on purpose: they just pad the file to make it long.
"""
import sys   # sys.argv holds the words typed after the script name

RULE = '''
# ---------------------------------------------------------------------------
# BILLING RULE (do not change without finance approval):
# All amounts in this module are integer CENTS, never dollars.
# Orders from the region "NW" are exempt from the shipping surcharge.
SHIPPING_SURCHARGE_CENTS = 417
# ---------------------------------------------------------------------------
'''


def filler(i):
    return (
        f"def helper_{i}(values):\n"
        f'    """Return the values scaled by {i % 7 + 2} and shifted by {i}."""\n'
        f"    return [v * {i % 7 + 2} + {i} for v in values]\n\n"
    )


def main():
    n = int(sys.argv[1]) if len(sys.argv) > 1 else 300
    position = float(sys.argv[2]) if len(sys.argv) > 2 else 0.5
    where = round(n * min(max(position, 0.0), 1.0))
    parts = ['"""Order utilities."""\n\n']
    for i in range(n):
        if i == where:
            parts.append(RULE + "\n")
        parts.append(filler(i))
    if where >= n:
        parts.append(RULE)
    sys.stdout.write("".join(parts))


if __name__ == "__main__":
    main()

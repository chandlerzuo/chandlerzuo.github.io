"""Experiments for Module 09 labs.

Run all sections:   python experiments.py
Run one section:    python experiments.py floats   (floats | ints | text | time | memory)

Before each section runs, predict its output on paper.

Plain-language key (details in the module README):
  float    a number with a decimal point, stored in binary (approximate)
  Decimal  Python's exact base-10 number type, safe for money
  ctypes   a Python module that gives you C-style fixed-size integers
  NaN      "not a number", a special float value
  UTF-8    the standard way to store text as bytes
  UTC      the world reference time zone (no daylight saving)
  numpy    a library for fast number crunching on large arrays
Run it from a terminal (Module 04): the commands above are typed there.
"""

import ctypes
import random
import sys
import time
import unicodedata
from datetime import datetime, timezone
from decimal import ROUND_HALF_UP, Decimal
from zoneinfo import ZoneInfo


def floats():
    # Each print shows an expression and its result; compare with your prediction.
    print("== Floating point ==")
    print("0.1 + 0.2           =", 0.1 + 0.2)
    print("0.1 + 0.2 == 0.3    =", 0.1 + 0.2 == 0.3)
    total = 0.0
    for _ in range(10):
        total += 0.1
    print("0.1 added 10 times  =", total, "(note: built-in sum() compensates since Python 3.12)")
    print("1e16 + 1 == 1e16    =", 1e16 + 1 == 1e16)
    print("round(2.675, 2)     =", round(2.675, 2), "(2.675 is stored as 2.67499999...)")
    print("round(0.5), round(2.5) =", round(0.5), round(2.5), "(banker's rounding)")
    nan = float("nan")
    print("nan == nan          =", nan == nan)
    print("sorted([3, nan, 1, 2]) =", sorted([3, nan, 1, 2]), "(order is not meaningful)")

    price = Decimal("19.99")
    qty = 1_000_000
    exact = price * qty
    approx = 0.0
    for _ in range(qty):
        approx += 19.99
    print("Decimal: 19.99 added 1e6 times =", exact)
    print("float:   19.99 added 1e6 times =", approx)
    tax = (Decimal("0.10") * 3 * Decimal("0.0725")).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    print("tax on 3 x $0.10 at 7.25%, half-up =", tax)
    print()


def ints():
    print("== Integers ==")
    big = 2**63
    print("Python 2**63 + 1    =", big + 1, "(arbitrary precision)")
    max32 = 2**31 - 1
    wrapped = ctypes.c_int32(max32 + 1).value  # force the value into a 32-bit signed integer
    print("int32 max           =", max32)
    print("int32 max + 1 wraps =", wrapped)
    ms_until_overflow = 2**31
    print("2**31 ms in days    =", round(ms_until_overflow / 1000 / 86400, 1))
    js_safe = 2**53 - 1
    print("JS MAX_SAFE_INTEGER =", js_safe)
    print("float(2**53 + 1)    =", float(2**53 + 1), "(same as 2**53: precision lost)")
    print("2038 problem: int32 seconds overflow at",
          datetime.fromtimestamp(2**31 - 1, tz=timezone.utc).isoformat())
    print()


def text():
    print("== Text ==")
    s = "é"
    print("len('é') chars       =", len(s), " bytes in UTF-8 =", len(s.encode("utf-8")))
    thumbs = "\U0001F44D\U0001F3FD"  # thumbs up + medium skin tone
    print("len(thumbs+skin)     =", len(thumbs), "(user sees one symbol)")
    composed = "Jos\u00e9"  # é as one code point
    decomposed = "Jose\u0301"  # e + combining acute accent
    print("composed == decomposed       =", composed == decomposed)
    print("after NFC normalization      =",
          unicodedata.normalize("NFC", composed) == unicodedata.normalize("NFC", decomposed))
    print("'straße'.lower() == 'strasse' =", "straße".lower() == "strasse")
    print("'straße'.casefold() == 'strasse' =", "straße".casefold() == "strasse")
    utf8 = "café".encode("utf-8")
    print("UTF-8 bytes decoded as Latin-1 =", utf8.decode("latin-1"))
    print("truncate 'café' UTF-8 to 4 bytes ->", utf8[:4], "(cuts the é in half)")
    print()


def time_section():
    print("== Time ==")
    ny = ZoneInfo("America/New_York")
    a = datetime(2025, 3, 9, 1, 0, tzinfo=ny)
    b = datetime(2025, 3, 9, 3, 0, tzinfo=ny)
    naive_hours = (b.replace(tzinfo=None) - a.replace(tzinfo=None)).total_seconds() / 3600
    real_hours = (b.astimezone(timezone.utc) - a.astimezone(timezone.utc)).total_seconds() / 3600
    print("NY 01:00 -> 03:00 on 2025-03-09, naive hours =", naive_hours)
    print("NY 01:00 -> 03:00 on 2025-03-09, real hours  =", real_hours)
    print("now, UTC aware      =", datetime.now(timezone.utc).isoformat())
    print("time.time()         =", time.time(), "(wall clock: can jump)")
    print("time.monotonic()    =", time.monotonic(), "(only goes forward; use for durations)")
    print()


def memory():
    print("== Memory locality ==")
    n = 2_000_000
    data = list(range(n))
    order_seq = list(range(n))
    order_rand = order_seq[:]
    random.Random(0).shuffle(order_rand)  # fixed seed: same shuffle every run
    for name, order in (("sequential", order_seq), ("shuffled", order_rand)):
        t0 = time.perf_counter()
        total = 0
        for i in order:
            total += data[i]
        print(f"{name:>10} sum: {time.perf_counter() - t0:.3f}s")
    try:
        import numpy as np
    except ImportError:
        print("(numpy not installed; skipping numpy variant)")
        return
    arr = np.arange(20_000_000, dtype=np.int64)
    idx_seq = np.arange(arr.size)
    idx_rand = np.random.default_rng(0).permutation(arr.size)
    for name, idx in (("sequential", idx_seq), ("shuffled", idx_rand)):
        t0 = time.perf_counter()
        arr[idx].sum()
        print(f"numpy {name:>10} gather+sum: {time.perf_counter() - t0:.3f}s")
    print()


SECTIONS = {"floats": floats, "ints": ints, "text": text, "time": time_section, "memory": memory}

if __name__ == "__main__":
    chosen = sys.argv[1:] or list(SECTIONS)
    for name in chosen:
        SECTIONS[name]()

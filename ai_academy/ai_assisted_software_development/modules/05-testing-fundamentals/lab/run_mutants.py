"""A tiny mutation tester for shipping.py (Lab 5.2).

A "mutant" is a copy of the code with one small deliberate bug added. For each one, this script copies the lab
folder to a temporary directory, applies the change, and runs your tests.
If the tests FAIL, the mutant is "killed" (good: your tests noticed the bug).
If the tests PASS, the mutant "survived" (your tests missed a real bug).
(Run it in a terminal; "python3 file.py" runs a Python program. A command-line
argument like my_other_tests.py is extra text typed after the command.)

    python3 run_mutants.py                       # uses test_shipping.py
    python3 run_mutants.py my_other_tests.py     # uses a different test file

Real projects use tools like mutmut (Python) or Stryker (JavaScript), which
generate mutants automatically. This script uses a fixed, hand-picked list so
results are easy to interpret.
"""
import os
import pathlib
import shutil
import subprocess
import sys
import tempfile

TARGET = "shipping.py"

# (description, original text, mutated text). Each original must appear exactly once.
MUTANTS = [
    ("allow zero weight",              "weight_kg <= 0 or",          "weight_kg < 0 or"),
    ("reject exactly 30 kg",           "weight_kg > 30:",            "weight_kg >= 30:"),
    ("1 kg boundary moved",            "if weight_kg <= 1:",         "if weight_kg < 1:"),
    ("5 kg boundary moved to 6 kg",    "elif weight_kg <= 5:",       "elif weight_kg <= 6:"),
    ("round down instead of up",       "math.ceil(weight_kg - 5)",   "int(weight_kg - 5)"),
    ("wrong per-kg rate",              "100 * math.ceil",            "10 * math.ceil"),
    ("wrong mid-tier base",            "cost = 800\n",               "cost = 850\n"),
    ("express ignored",                "cost *= 2",                  "cost *= 1"),
    ("express inverted",               "if express:",                "if not express:"),
    ("international check inverted",   'country != "US"',            'country == "US"'),
    ("wrong international fee",        "cost += 1500",               "cost += 150"),
    ("lowercase country accepted",     " or not country.isupper()",  ""),
    ("country length unchecked",       "len(country) != 2 or ",      ""),
    ("fee doubled by express",
     '    if express:\n        cost *= 2\n    if country != "US":\n        cost += 1500\n',
     '    if country != "US":\n        cost += 1500\n    if express:\n        cost *= 2\n'),
]

# Equivalent mutants change the code but not its behavior, so no test can kill
# them. They're reported separately and excluded from the score. Can you see why
# this one is equivalent?
EQUIVALENT = [
    ("5 kg boundary made strict",      "elif weight_kg <= 5:",       "elif weight_kg < 5:"),
]


def run_tests(workdir, test_file):
    # Remove cached bytecode (Python's saved, pre-translated copy of a file): two mutants of the same size written within the
    # same second could otherwise reuse a stale .pyc and give wrong results.
    for cache in pathlib.Path(workdir).rglob("__pycache__"):
        shutil.rmtree(cache)
    env = dict(os.environ, PYTHONDONTWRITEBYTECODE="1")
    result = subprocess.run(
        [sys.executable, "-m", "pytest", "-q", "-x", "-p", "no:cacheprovider", test_file],
        cwd=workdir, capture_output=True, text=True, env=env,
    )
    return result.returncode  # the exit code: 0 means every test passed


def main():
    here = pathlib.Path(__file__).resolve().parent
    test_file = sys.argv[1] if len(sys.argv) > 1 else "test_shipping.py"
    source = (here / TARGET).read_text()

    with tempfile.TemporaryDirectory() as tmp:
        work = pathlib.Path(tmp) / "lab"
        shutil.copytree(here, work, ignore=shutil.ignore_patterns("__pycache__", ".pytest_cache"))

        if run_tests(work, test_file) != 0:
            sys.exit("Your tests fail on the ORIGINAL code. Fix them before mutation testing.")

        killed = 0
        results = []
        for desc, old, new in MUTANTS + EQUIVALENT:
            count = source.count(old)
            if count != 1:
                sys.exit(f"Mutant '{desc}' expected 1 match in {TARGET}, found {count}. "
                         f"Did shipping.py change?")
            (work / TARGET).write_text(source.replace(old, new))
            results.append((desc, run_tests(work, test_file) == 0))
        (work / TARGET).write_text(source)

    for desc, survived in results[:len(MUTANTS)]:
        killed += not survived
        print(f"{'SURVIVED' if survived else 'killed  '}  {desc}")
    print("\nEquivalent mutants (not scored):")
    for desc, survived in results[len(MUTANTS):]:
        print(f"{'SURVIVED' if survived else 'killed  '}  {desc}"
              + ("" if survived else "   <- a test fails on behavior-identical code; is it flaky?"))
    print(f"\nMutation score: {killed}/{len(MUTANTS)} killed")


if __name__ == "__main__":
    main()

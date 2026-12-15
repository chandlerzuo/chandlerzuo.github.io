#!/usr/bin/env bash
# `cat > file <<'PY' ... PY` writes the lines between the markers into a file; `git commit -qm` = commit quietly with a message. `.pyc` files in __pycache__ are Python-generated cache; the .env key is fake.
# Lab T1.3: creates a repo where an "AI agent" left a pile of uncommitted changes:
# a real bug fix, a new test, a stray debug print, an unrelated rename, a .env file
# with a fake key, and a __pycache__ folder. Your job: review and commit only the good parts.
#   ./make_ai_mess_scenario.sh ~/git-practice/mess
. "$(dirname "$0")/_common.sh"
T="$1"; prepare_target "$T"; cd "$T"
git init -q -b main .
local_identity . Student student@example.com

cat > report.py <<'PY'
"""Small helpers for printing score reports."""


def average(values):
    """Mean of a list of numbers."""
    return sum(values) / len(values)


def spread(values):
    """Difference between the largest and smallest value."""
    return max(values) - min(values)


def format_report(name, values):
    """One line of the report, e.g. 'Ana: 82.5'."""
    avg = average(values)
    return f"{name}: {avg:.1f}"


def header(title):
    """Underlined report title."""
    return f"{title}\n{'=' * len(title)}"


def summarize(rows):
    """All report lines joined with newlines."""
    lines = []
    for name, values in rows:
        lines.append(format_report(name, values))
    return "\n".join(lines)
PY
git add report.py && git commit -qm "Add report helpers"

# The "agent's" changes, left uncommitted:
python3 - <<'PY'
s = open("report.py").read()
s = s.replace('    """Mean of a list of numbers."""\n    return sum',
              '    """Mean of a list of numbers."""\n    if not values:\n        return 0.0\n    return sum')
s = s.replace('    avg = average(values)\n', '    avg = average(values)\n    print("DEBUG avg", avg)\n')
s = s.replace('def summarize(rows):', 'def summarize_rows(rows):')
open("report.py", "w").write(s)
PY
cat > test_report.py <<'PY'
from report import average


def test_average_empty():
    assert average([]) == 0.0


def test_average():
    assert average([1, 2, 3]) == 2.0
PY
echo 'OPENAI_API_KEY=sk-fake-0000000000000000' > .env
mkdir -p __pycache__ && printf 'x' > __pycache__/report.cpython-312.pyc
echo "Scenario ready in $T. Start with: cd $T && git status && git diff"

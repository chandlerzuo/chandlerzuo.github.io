#!/usr/bin/env bash
# A "scenario script" is a shell script (a file of commands run top to bottom) that builds a practice repository for you.
# `cat > file <<'PY' ... PY` writes the lines between the markers into a file; `git commit -qm` = commit quietly with a message; `git switch -qc` creates and moves to a new branch.
# Lab T1.2: creates a repo where merging an "AI" branch into main conflicts.
#   ./make_conflict_scenario.sh ~/git-practice/conflict
# Then: cd there, run `git merge ai/student-discount`, resolve, and run `python3 check.py`.
. "$(dirname "$0")/_common.sh"
T="$1"; prepare_target "$T"; cd "$T"
git init -q -b main .
local_identity . Student student@example.com

cat > pricing.py <<'PY'
def price(base, quantity):
    """Total price for `quantity` tickets at `base` dollars each."""
    total = base * quantity
    return total
PY
cat > README.md <<'MD'
# Ticket pricing

Computes ticket totals.

## Rules

- Price is base x quantity.
MD
git add . && git commit -qm "Add ticket pricing"

git switch -qc ai/student-discount
cat > pricing.py <<'PY'
def price(base, quantity, student=False):
    """Total price for `quantity` tickets at `base` dollars each."""
    total = base * quantity
    if student:
        total = total * 0.8
    return total
PY
python3 - <<'PY'
s = open("README.md").read()
if "Students get" not in s:
    s = s.replace("- Price is base x quantity.\n", "- Price is base x quantity.\n- Students get 20% off.\n")
open("README.md", "w").write(s)
PY
git commit -qam "Add 20% student discount"

git switch -q main
cat > pricing.py <<'PY'
def price(base, quantity):
    """Total price for `quantity` tickets at `base` dollars each."""
    total = round(base * quantity, 2)
    return total
PY
python3 - <<'PY'
s = open("README.md").read()
s = s.replace("Computes ticket totals.\n", "Computes ticket totals, rounded to cents.\n")
open("README.md", "w").write(s)
PY
git commit -qam "Round totals to cents"

cat > check.py <<'PY'
# Run after resolving the merge: python3 check.py
from pricing import price

assert price(10, 3) == 30, "plain price broke"
assert price(19.99, 3) == 59.97, "rounding to cents was lost (main's change)"
assert price(10, 3, student=True) == 24, "student discount was lost (the branch's change)"
assert price(19.99, 3, student=True) == 47.98, "discount must be applied before rounding to cents"
print("OK: both changes survived the merge")
PY
git add check.py && git commit -qm "Add merge check script"
echo "Scenario ready in $T"
echo "  cd $T && git log --oneline --graph --all"
echo "  git merge ai/student-discount    # expect a conflict in pricing.py only"

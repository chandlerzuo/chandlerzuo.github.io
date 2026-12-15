#!/usr/bin/env bash
# Lab 22.2: creates a local git repo with ~60 commits, one of which introduces
# a subtle regression. Usage:  bash make_bisect_repo.sh /tmp/bisect-lab
# Requires git and Python 3.11+ with pytest (uv tool install pytest, or pip install pytest).
#
# In plain terms: a script is a text file of terminal commands run in order.
# A git repository ("repo") is a project folder whose full change history is
# recorded; a commit is one saved snapshot in that history; a tag is a name
# attached to a commit (here, v1.0) so you can refer to it later.
#
# `set -euo pipefail` makes the script stop at the first error instead of
# carrying on (-e), treat unset variables as errors (-u), and catch failures
# inside pipelines (pipefail).
set -euo pipefail

# The first argument you pass to the script is the folder to create; the
# ":?" part prints a usage message and stops if you forget it.
DEST="${1:?usage: make_bisect_repo.sh <new-directory>}"
if [ -e "$DEST" ]; then
  echo "error: $DEST already exists; choose a new directory" >&2
  exit 1
fi

mkdir -p "$DEST"            # create the folder (and parents if needed)
cd "$DEST"
git init -q -b main           # turn it into a new git repo with a branch named main
# Identity recorded on each commit (only for this repo, not your global git setup)
git config user.name "Lab Bot"
git config user.email "lab@example.invalid"

# Helper: stage every change (git add -A), then save it as a commit with the
# message given as the first argument (-q means quiet, -m sets the message).
commit() { git add -A && git commit -q -m "$1"; }

mkdir -p shop tests
touch shop/__init__.py

# `cat > file <<'EOF' ... EOF` writes the lines up to EOF into the file.
cat > shop/pricing.py <<'EOF'
"""Pricing rules for the shop."""
from decimal import Decimal, ROUND_HALF_UP

TAX_RATE = Decimal("0.0825")
CENT = Decimal("0.01")


def to_cents(amount: Decimal) -> Decimal:
    """Round a money amount to cents, halves rounding up (finance rule FIN-12)."""
    return amount.quantize(CENT, rounding=ROUND_HALF_UP)


def subtotal(items):
    """items: list of (unit_price: str, quantity: int)."""
    return to_cents(sum((Decimal(p) * q for p, q in items), Decimal("0")))


def tax(amount: Decimal) -> Decimal:
    return to_cents(amount * TAX_RATE)


def total(items):
    s = subtotal(items)
    return s + tax(s)
EOF

cat > tests/test_pricing.py <<'EOF'
from decimal import Decimal
from shop.pricing import subtotal, tax, total


def test_subtotal_simple():
    assert subtotal([("2.50", 2), ("1.00", 1)]) == Decimal("6.00")


def test_tax_half_cent_rounds_up():
    # 10.00 * 0.0825 = 0.825 -> 0.83 under FIN-12
    assert tax(Decimal("10.00")) == Decimal("0.83")


def test_total():
    assert total([("5.00", 2)]) == Decimal("10.83")
EOF

cat > NOTES.md <<'EOF'
# Shop notes
EOF
commit "Initial pricing module with tests"
git tag v1.0

# Commit number (out of 60) that secretly introduces the bug. Do not peek: the
# lab asks you to find it with git bisect.
BAD_AT=39
for i in $(seq 1 60); do
  if [ "$i" -eq "$BAD_AT" ]; then
    python3 - <<'PY'
import re, pathlib
p = pathlib.Path("shop/pricing.py")
s = p.read_text()
s = s.replace("from decimal import Decimal, ROUND_HALF_UP", "from decimal import Decimal")
s = s.replace(
    '    return amount.quantize(CENT, rounding=ROUND_HALF_UP)',
    '    return round(amount, 2)',
)
p.write_text(s)
PY
    commit "Refactor: simplify cent rounding with built-in round()"
    continue
  fi
  # Cycle through four kinds of harmless commits, chosen by i modulo 4
  # (the remainder after dividing i by 4).
  case $((i % 4)) in
    0) echo "- note $i: reviewed pricing edge cases" >> NOTES.md
       commit "Docs: add note $i" ;;
    1) printf '\n\ndef helper_%s(x):\n    """Utility added in change %s."""\n    return x\n' "$i" "$i" >> shop/utils.py
       commit "Add helper_$i utility" ;;
    2) printf '\n\ndef test_helper_%s():\n    from shop.utils import helper_%s\n    assert helper_%s(%s) == %s\n' "$((i-1))" "$((i-1))" "$((i-1))" "$i" "$i" >> tests/test_utils.py
       commit "Test helper_$((i-1))" ;;
    3) sed -i.bak "1s/.*/\"\"\"Pricing rules for the shop (rev $i).\"\"\"/" shop/pricing.py && rm -f shop/pricing.py.bak
       commit "Pricing: update module docstring (rev $i)" ;;
  esac
done

echo "Created $(git rev-list --count HEAD) commits in $DEST"
echo "Next: cd $DEST && python -m pytest -q"

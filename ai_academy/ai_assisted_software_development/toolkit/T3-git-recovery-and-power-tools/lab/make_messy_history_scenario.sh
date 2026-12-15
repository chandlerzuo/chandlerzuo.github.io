#!/usr/bin/env bash
# Scenario: a feature branch full of "wip" commits, plus a bug fix that was committed to the wrong branch.
# Your jobs: (1) move the util.py fix onto main with cherry-pick,
#            (2) clean the feature branch into 2 logical commits before opening a PR.
#
#   ./make_messy_history_scenario.sh /tmp/t3-messy
# (`source` runs the shared setup in _common.sh; `commit "msg"` stages everything and commits.
#  `cat > file <<'PY' ... PY` writes the lines between the markers into a file.)
source "$(dirname "$0")/_common.sh"

cat > report.py <<'PY'
def summarize(rows):
    return {"count": len(rows)}
PY
cat > util.py <<'PY'
def parse_amount(text):
    return int(text)
PY
commit "Add report.summarize and util.parse_amount"

git switch -q -c feature/report-totals
cat > report.py <<'PY'
def summarize(rows):
    total = sum(r["amount"] for r in rows)
    return {"count": len(rows), "total": total}
PY
commit "wip"
cat > report.py <<'PY'
def summarize(rows):
    rows = rows or []
    total = sum(r["amount"] for r in rows)
    return {"count": len(rows), "total": totl}
PY
commit "more wip"
cat > util.py <<'PY'
def parse_amount(text):
    # CSV exports contain values like "1,200"
    return int(text.replace(",", "").strip())
PY
commit "parse_amount: accept thousands separators (main needs this too!)"
cat > report.py <<'PY'
def summarize(rows):
    rows = rows or []
    total = sum(r["amount"] for r in rows)
    return {"count": len(rows), "total": total}
PY
commit "oops fix typo"
cat > test_report.py <<'PY'
from report import summarize


def test_totals():
    rows = [{"amount": 3}, {"amount": 4}]
    assert summarize(rows) == {"count": 2, "total": 7}
PY
commit "tests"
cat >> test_report.py <<'PY'


def test_none_rows():
    assert summarize(None) == {"count": 0, "total": 0}
PY
commit "address review"

echo "Scenario ready in $(pwd)"
git log --oneline main..feature/report-totals

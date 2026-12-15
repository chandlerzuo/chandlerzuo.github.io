#!/usr/bin/env bash
# Scenario: an AI agent "cleaned up" by running `git reset --hard` and deleting a branch.
# Your job: get both pieces of work back using the reflog.
#
#   ./make_lost_commit_scenario.sh /tmp/t3-lost
#   cd /tmp/t3-lost && git log --oneline --all     # the work seems gone
# (`source` runs the shared setup in _common.sh: it creates the empty repository and defines the helper `commit`.
#  `cat > file <<'PY' ... PY` writes the lines between the PY markers into a file.)
source "$(dirname "$0")/_common.sh"

cat > pricing.py <<'PY'
def total(prices):
    return sum(prices)
PY
commit "Add pricing.total"

# git switch -c creates a new branch and moves onto it.
git switch -q -c feature/discounts
cat > pricing.py <<'PY'
def total(prices, discount=0.0):
    subtotal = sum(prices)
    return round(subtotal * (1 - discount), 2)
PY
commit "Support a percentage discount in total()"
cat >> pricing.py <<'PY'


def student_discount(prices):
    return total(prices, discount=0.10)
PY
commit "Add student_discount helper"

git switch -q -c experiment/caching
cat > cache.py <<'PY'
_cache = {}

def cached_total(key, prices):
    if key not in _cache:
        from pricing import total
        _cache[key] = total(prices)
    return _cache[key]
PY
commit "Experiment: memoize totals"

# The "agent" goes back to the feature branch, throws away two commits, and deletes the experiment.
# reset --hard HEAD~2 moves the branch back two commits and discards their changes from disk;
# branch -D force-deletes a branch. The reflog still remembers both.
git switch -q feature/discounts
tick; git reset -q --hard HEAD~2
git branch -q -D experiment/caching

echo "Scenario ready in $(pwd)"
echo "The discount work and the caching experiment both look lost. Recover them."

#!/usr/bin/env bash
# Lab T2.1/T2.2: an offline "GitHub". Creates:
#   TARGET/origin.git   a bare repository playing the role of GitHub
#   TARGET/alice        your clone (you are Alice)
#   TARGET/bob          a teammate's clone (drive it yourself, or use teammate.sh)
# Alice has one unpushed commit on main; Bob has already pushed a different one,
# so Alice's first push will be rejected. Alice also has a messy feature branch to clean up.
#   ./make_two_devs_scenario.sh ~/git-practice/team
# Terms: "bare" repository = history only, no editable files (what a server keeps); "clone" = full copy;
# "push" uploads commits to the origin; "-q" means quiet (suppress progress output).
. "$(dirname "$0")/_common.sh"
# Commits here should carry Alice's and Bob's repo-local identities, not the generic one.
unset GIT_AUTHOR_NAME GIT_AUTHOR_EMAIL GIT_COMMITTER_NAME GIT_COMMITTER_EMAIL
T="$1"; prepare_target "$T"; T="$(cd "$T" && pwd)"; cd "$T"
git init -q --bare -b main origin.git

git clone -q origin.git alice 2>/dev/null
local_identity alice Alice alice@example.com
cd alice
cat > duration.py <<'PY'
def parse_duration(text):
    """Return the number of minutes in text such as 1h30m."""
    hours, _, rest = text.partition("h")
    minutes = rest.rstrip("m") or "0"
    return int(hours) * 60 + int(minutes)
PY
cat > test_duration.py <<'PY'
from duration import parse_duration


def test_hours_and_minutes():
    assert parse_duration("1h30m") == 90
PY
printf '# Durations\n\nParse durations like 1h30m.\n' > README.md
git add . && git commit -qm "Initial parser" && git push -q -u origin main 2>/dev/null

cd "$T"; git clone -q origin.git bob; local_identity bob Bob bob@example.com
cd bob
printf '# Durations\n\nParse durations like 1h30m.\n\n## Development\n\nRun `pytest`.\n' > README.md
git commit -qam "Document how to run tests" && git push -q 2>/dev/null

cd "$T/alice"
cat >> test_duration.py <<'PY'


def test_hours_only():
    assert parse_duration("2h") == 120
PY
git commit -qam "Test hours-only input"

# create and switch to a new branch (-c = create) starting at main~1, i.e. one commit before main
git switch -qc feature/minutes-only main~1  # branched from the initial commit
python3 - <<'PY'
s = open("duration.py").read()
s = s.replace('    hours, _, rest = text.partition("h")\n',
              '    if "h" not in text:\n        return int(text.rstrip("m"))\n    hours, _, rest = text.partition("h")\n')
open("duration.py", "w").write(s)
PY
git commit -qam "Support minutes-only input"
printf 'from duration import parse_duraton\n\n\ndef test_minutes_only():\n    assert parse_duraton("45m") == 45\n' > test_minutes.py
git add test_minutes.py && git commit -qm "wip"
sed -i.bak 's/parse_duraton/parse_duration/g' test_minutes.py && rm -f test_minutes.py.bak
git commit -qam "fix"
git switch -q main
echo "Scenario ready in $T"
echo "  cd $T/alice && git status -sb && git push      # expect: rejected"
echo "  teammate.sh $T conflict|branch                 # make Bob push more work"

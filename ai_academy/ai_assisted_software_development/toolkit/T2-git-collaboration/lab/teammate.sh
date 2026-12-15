#!/usr/bin/env bash
# Simulates your teammate Bob pushing new work to the shared remote.
#   ./teammate.sh TARGET conflict   Bob edits the same docstring line Alice will edit, then pushes main
#   ./teammate.sh TARGET branch     Bob adds a commit to origin/feature/minutes-only (push it as Alice first)
#   ./teammate.sh TARGET clean      Bob pushes an unrelated change to main
# Terms: "pull --rebase" downloads new commits and replays Bob's own on top; "push" uploads to origin;
# "fetch" downloads without changing files; "sed" is a text-replace tool.
. "$(dirname "$0")/_common.sh"
unset GIT_AUTHOR_NAME GIT_AUTHOR_EMAIL GIT_COMMITTER_NAME GIT_COMMITTER_EMAIL
T="${1:-}"; MODE="${2:-}"
[ -d "$T/bob/.git" ] || die "usage: $0 TARGET conflict|branch|clean (TARGET made by make_two_devs_scenario.sh)"
cd "$T/bob"
git -c user.name=Bob -c user.email=bob@example.com pull -q --rebase 2>/dev/null || die "Bob's clone has local problems; inspect $T/bob"
case "$MODE" in
  conflict)
    sed -i.bak 's/"""Return the number of minutes in text such as 1h30m."""/"""Return total minutes for durations such as 1h30m (hours optional)."""/' duration.py && rm -f duration.py.bak
    git commit -qam "Clarify docstring"; git push -q 2>/dev/null
    echo "Bob pushed a docstring change to main. In alice/, edit the same docstring, commit, and push." ;;
  branch)
    git fetch -q
    git rev-parse -q --verify origin/feature/minutes-only >/dev/null || die "push feature/minutes-only from alice first"
    git switch -q feature/minutes-only 2>/dev/null || git switch -q -c feature/minutes-only --track origin/feature/minutes-only
    git pull -q --rebase 2>/dev/null || true
    printf '\n\ndef test_bare_number_is_minutes():\n    assert parse_duration("5") == 5\n' >> test_duration.py
    git commit -qam "Add edge-case test for bare numbers"; git push -q 2>/dev/null
    git switch -q main
    echo "Bob pushed a commit to origin/feature/minutes-only. Now try rewriting that branch in alice/ and pushing with --force-with-lease." ;;
  clean)
    printf 'MIT License (placeholder)\n' > LICENSE; git add LICENSE
    git commit -qm "Add license placeholder"; git push -q 2>/dev/null
    echo "Bob pushed an unrelated commit to main." ;;
  *) die "mode must be conflict, branch, or clean" ;;
esac

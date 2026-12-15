# Shared helpers for the toolkit git scenario scripts. "Sourced" means another script loads this file with `.` so its functions become available; it is not run on its own.
# `set -euo pipefail` below makes the script stop at the first error. `export` sets an environment variable (a named setting that programs read), here to give git a fixed identity.
# Every scenario uses a generic identity and ignores your global git config,
# so nothing here reads or changes your own settings.
set -euo pipefail
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1
export GIT_AUTHOR_NAME=Student GIT_AUTHOR_EMAIL=student@example.com
export GIT_COMMITTER_NAME=Student GIT_COMMITTER_EMAIL=student@example.com
export GIT_PAGER=cat

die() { echo "error: $*" >&2; exit 1; }

# prepare_target DIR: refuse to clobber anything or to nest inside an existing repo.
prepare_target() {
  local target="$1"
  [ -n "$target" ] || die "usage: $0 TARGET_DIR"
  if [ -e "$target" ] && [ -n "$(ls -A "$target" 2>/dev/null)" ]; then
    die "$target already exists and is not empty; pick a new directory"
  fi
  local parent
  parent="$(cd "$(dirname "$target")" 2>/dev/null && pwd)" || die "parent directory of $target does not exist"
  if git -C "$parent" rev-parse --is-inside-work-tree >/dev/null 2>&1 && [ "${ALLOW_NESTED:-0}" != 1 ]; then
    die "$parent is inside an existing git repository. Choose a directory outside any repo (e.g. ~/git-practice/...) or set ALLOW_NESTED=1."
  fi
  mkdir -p "$target"
}

# Give each scenario repo its own local identity so your commits there are clearly practice commits.
local_identity() { git -C "$1" config user.name "$2"; git -C "$1" config user.email "$3"; }

#!/usr/bin/env bash
# Scenario: an AI agent hard-coded an API key, then "fixed" it by deleting the line in a later commit.
# The key is FAKE and does nothing. Your jobs: prove it's still in history, then remove it from history.
#
#   ./make_secret_in_history_scenario.sh /tmp/t3-secret
# (`source` runs the shared setup in _common.sh; `commit "msg"` stages everything and commits.
#  `cat > file <<'PY' ... PY` writes the lines between the markers into a file.
#  os.environ reads an environment variable: a named setting supplied from outside the code.)
source "$(dirname "$0")/_common.sh"

cat > app.py <<'PY'
import os

def client():
    return {"key": os.environ["WEATHER_API_KEY"]}
PY
commit "Add weather client"

cat > app.py <<'PY'
import os

API_KEY = "FAKE_API_KEY_0000_not_real"   # TODO move to env

def client():
    return {"key": API_KEY}
PY
commit "Make client work locally"

cat > forecast.py <<'PY'
from app import client

def today():
    return client()
PY
commit "Add forecast.today"

cat > app.py <<'PY'
import os

def client():
    return {"key": os.environ["WEATHER_API_KEY"]}
PY
commit "Remove hard-coded key"

echo "notes" > NOTES.md
commit "Add notes"

echo "Scenario ready in $(pwd)"
echo "The current files contain no key. Does the repository?"

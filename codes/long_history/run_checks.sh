#!/usr/bin/env bash
# Direct checks of why SASRec beats the first architecture (input-scale mismatch): matched
# initialisation of the side tables, untied input/output item tables, and embedding norms.
set -euo pipefail
cd "$(dirname "$0")/code"
run() { local name=$1; shift; [ -f ../data/results/$name.json ] || \
        python3 -I train.py --name "$name" --ulr 1.0 "$@" > ../data/logs/$name.log 2>&1; }
run X_sideinit_w365_L10 --L 10 --window 365 --regime shuffle --ablate sideinit
run X_untie_w365_L10    --L 10 --window 365 --regime shuffle --ablate untie
python3 -I norms_check.py | tee ../outputs/results_norms.md

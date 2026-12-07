#!/usr/bin/env bash
# Follow-up: on top of approach A (short history at training time), does a long history at
# inference time help? Needs the A checkpoints from run_all.sh. About 1.5 hours.
set -euo pipefail
cd "$(dirname "$0")/code"
run() { local name=$1; shift; [ -f ../data/results/$name.json ] || \
        python3 -I train.py --name "$name" "$@" > ../data/logs/$name.log 2>&1; }

# 1. inference only: band widening, position interpolation, retrieval blend
python3 -I infer_long.py > ../data/logs/infer_long.log 2>&1

# 2. contrast: brief fine-tuning of A on the last year of labels (user vectors frozen).
#    FT_L10 is the control: the same extra training without a longer history.
FT="--init U_wall_L10 --uid --ulr 0 --window 365 --regime shuffle --n_val 6"
run FT_L10_3M  $FT --L 10  --budget 3e6
run FT_L50_1M  $FT --L 50  --budget 1e6
run FT_L50_3M  $FT --L 50  --budget 3e6
run FT_L50_10M $FT --L 50  --budget 1e7
run FT_L200_3M $FT --L 200 --budget 3e6
run FT_L10_10M  $FT --L 10  --budget 1e7
run FT_L200_10M $FT --L 200 --budget 1e7

python3 -I analyze_infer.py | tee ../outputs/results_followup.md

# 3. why can't A learn the retrieval blend? Representability probes, then retrain A with
#    output heads that can express what h . e_i cannot (per-item bias, cosine term).
python3 -I probe_blend.py > ../data/logs/probe_blend.log 2>&1
for H in dot+bias dot+cos dot+cos+bias; do
  run H_${H//+/_} --L 10 --window all --uid --ulr 1.0 --regime stream --head $H
done
python3 -I decomp_blend.py > ../data/logs/decomp_blend.log 2>&1
python3 -I analyze_probe.py | tee ../outputs/results_probe.md

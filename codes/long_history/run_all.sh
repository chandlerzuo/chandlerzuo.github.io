#!/usr/bin/env bash
# Reproduce the long-history post end to end: download -> preprocess -> train all arms -> figures.
# Needs numpy, pandas, matplotlib, torch (MPS or CPU). About 6 hours on an M-series laptop.
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p data/raw data/logs data/results

# MovieLens-32M. The official source is https://files.grouplens.org/datasets/movielens/ml-32m.zip;
# prep.py checks the row and user counts against the official README.
if [ ! -f data/raw/ratings.csv ]; then
  curl -sSL -o data/raw/ratings.csv \
    https://huggingface.co/datasets/nasserCha/movielens_ratings_32m/resolve/main/ratings.csv
fi
cd code
[ -f ../data/events.npz ] || python3 -I prep.py

ULR=1.0    # user-embedding Adagrad lr, chosen on validation (see README)
run() { local name=$1; shift; [ -f ../data/results/$name.json ] || \
        python3 -I train.py --name "$name" --ulr $ULR "$@" > ../data/logs/$name.log 2>&1; }

# Arms that bracket the question. 'shuffle' arms train from scratch on their window for the
# same 31M label passes that one streamed pass over all 28 years costs.
run U_wall_L10      --L 10  --window all --uid --regime stream   # A: recurring training, short seq + ID
run G_w365_L800     --L 800 --window 365       --regime shuffle  # B: 1-year labels, long history
run B_s1            --L 800 --window 365       --regime shuffle --seed 1
run U_wall_L800     --L 800 --window all --uid --regime stream   # A+B
run U_wall_L10_shuf --L 10  --window all --uid --regime shuffle  # A, one shuffled epoch
run U_w365_L10      --L 10  --window 365 --uid --regime shuffle

# Control: ~915k labels (the size of the 1-year window) drawn from 1, 4 or 28 years
for seed in 0 1; do
  [ $seed = 1 ] && run C_w365_s1 --L 50 --window 365 --seed 1    # seed 0 is G_w365_L50
  run C_w1461_s$seed --L 50 --window 1461 --seed $seed --label_frac 0.17357
  run C_wall_s$seed  --L 50 --window all  --seed $seed --label_frac 0.029528 --regime shuffle
done

# Grid: label window x history length, no user ID
for L in 10 50 200 800; do
  for W in 91 365 1461; do run G_w${W}_L${L} --L $L --window $W --regime shuffle; done
  run G_wall_L${L} --L $L --window all --regime stream
done

python3 -I eval_trunc.py
python3 -I analyze.py | tee ../outputs/results.md

# Follow-up post section: long history at inference only
../run_followup.sh

# 1-epoch versions, SASRec replication and FLOPs scaling view
../run_scaling.sh
../run_sasrec.sh
../run_checks.sh

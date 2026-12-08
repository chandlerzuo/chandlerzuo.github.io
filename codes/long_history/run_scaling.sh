#!/usr/bin/env bash
# 1-epoch versions of every arm (isolates the multi-epoch effect) and the SASRec replication.
# Needs run_all.sh's prep (and its FT init checkpoint). About 3 hours.
set -euo pipefail
cd "$(dirname "$0")/code"
ULR=1.0
run() { local name=$1; shift; [ -f ../data/results/$name.json ] || \
        python3 -I train.py --name "$name" --ulr $ULR "$@" > ../data/logs/$name.log 2>&1; }

# 1. one-epoch versions of the windowed arms (ours)
for L in 10 50 200 800; do
  for W in 91 365 1461; do run G_w${W}_L${L}_e1 --L $L --window $W --regime shuffle --epochs 1; done
done
run U_w365_L10_e1 --L 10 --window 365 --uid --regime shuffle --epochs 1
run C_w1461_e1 --L 50 --window 1461 --label_frac 0.17357  --regime shuffle --epochs 1
run C_wall_e1  --L 50 --window all  --label_frac 0.029528 --regime shuffle --epochs 1
FT="--init U_wall_L10 --uid --ulr 0 --window 365 --regime shuffle --n_val 6"
run FT_L10_1M  $FT --L 10  --budget 1e6
run FT_L200_1M $FT --L 200 --budget 1e6

# 2. SASRec-style architecture, same data, loss and compute budgets
S="--arch sasrec"
run S_U_wall_L10 $S --L 10 --window all --uid --regime stream
for L in 10 50 200 800; do
  run S_G_wall_L${L}     $S --L $L --window all  --regime stream
  run S_G_w365_L${L}_e1  $S --L $L --window 365  --regime shuffle --epochs 1
  run S_G_w1461_L${L}_e1 $S --L $L --window 1461 --regime shuffle --epochs 1
done
run S_C_w1461_e1 $S --L 50 --window 1461 --label_frac 0.17357 --regime shuffle --epochs 1
for L in 10 50 200 800; do
  run S_G_w365_L${L}  $S --L $L --window 365  --regime shuffle
  run S_G_w1461_L${L} $S --L $L --window 1461 --regime shuffle
done
run S_C_w1461 $S --L 50 --window 1461 --label_frac 0.17357 --regime shuffle

# 3. why is SASRec better? Ablate ours towards SASRec, one difference at a time
for X in noside scale chunk abspos noside,scale,chunk,abspos; do
  run X_${X//,/_}_w365_L10 --L 10 --window 365 --regime shuffle --ablate $X
done

python3 -I analyze_scaling.py | tee ../outputs/results_scaling.md

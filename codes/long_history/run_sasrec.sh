#!/usr/bin/env bash
# The remaining SASRec arms, so that every section of the post rests on SASRec: user-ID
# variants, the 3-month row, shuffled order, a second seed, label-count controls, truncation,
# serving a longer history, and fine-tunes. Needs run_scaling.sh first. About 3 hours.
set -euo pipefail
cd "$(dirname "$0")/code"
ULR=1.0
run() { local name=$1; shift; [ -f ../data/results/$name.json ] || \
        python3 -I train.py --name "$name" --ulr $ULR --arch sasrec "$@" > ../data/logs/$name.log 2>&1; }

run S_U_wall_L10_shuf --L 10  --window all --uid --regime shuffle --epochs 1
run S_U_wall_L800     --L 800 --window all --uid --regime stream
run S_U_w365_L10      --L 10  --window 365 --uid --regime shuffle
run S_U_w365_L10_e1   --L 10  --window 365 --uid --regime shuffle --epochs 1
run S_B_s1            --L 800 --window 365 --regime shuffle --seed 1
for L in 10 50 200 800; do
  run S_G_w91_L${L}_e1 --L $L --window 91 --regime shuffle --epochs 1
  run S_G_w91_L${L}    --L $L --window 91 --regime shuffle
done
# label-count controls: ~915k labels from 1, 4 or 28 years (seed 0 of 1y is S_G_w365_L50)
run S_C_w365_s1  --L 50 --window 365  --seed 1 --regime shuffle
run S_C_w1461_s1 --L 50 --window 1461 --seed 1 --label_frac 0.17357  --regime shuffle
run S_C_wall_s0  --L 50 --window all  --seed 0 --label_frac 0.029528 --regime shuffle
run S_C_wall_s1  --L 50 --window all  --seed 1 --label_frac 0.029528 --regime shuffle
run S_C_wall_e1  --L 50 --window all  --seed 0 --label_frac 0.029528 --regime shuffle --epochs 1
# fine-tuning ID, 28y, 1 ep, L=10 on the last year (user vectors frozen); L=10 is the control
FT="--init S_U_wall_L10 --uid --ulr 0 --window 365 --regime shuffle --n_val 6"
for E in 1 3 11; do
  for L in 10 50 200; do run S_FT_L${L}_e${E} $FT --L $L --epochs $E; done
done

python3 -I eval_trunc.py > ../data/logs/eval_trunc.log 2>&1
python3 -I infer_long.py > ../data/logs/infer_long.log 2>&1

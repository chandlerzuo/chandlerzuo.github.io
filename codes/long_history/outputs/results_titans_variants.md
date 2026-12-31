# MAC, MAG and MAL: matched-label pilot

All arms start from the same pretrained SASRec checkpoint and fine-tune on two epochs of 65,536 sampled recent-year labels. Each seed uses the same label order across arms. These schedules match label passes, not FLOPs. Validation selects a checkpoint; the test has 75,322 events from 8,774 users. Paired bootstrap intervals resample users, conditional on the trained models; the two fine-tuning seeds share the pretrained checkpoint.

| arm | seed | best epoch | validation NDCG@10 | test NDCG@10 | vs matched no-memory control |
|---|---:|---:|---:|---:|---:|
| No memory | 0 | 1 | 0.07987 | 0.10439 | — |
| Weighted mean | 0 | 1 | 0.07991 | 0.10442 | +0.00003 [-0.00004, +0.00010] |
| Earlier gated residual | 0 | 1 | 0.07985 | 0.10439 | -0.00000 [-0.00002, +0.00001] |
| MAC | 0 | 2 | 0.07983 | 0.10328 | -0.00111 [-0.00172, -0.00048] |
| MAG | 0 | 2 | 0.07934 | 0.10362 | -0.00077 [-0.00137, -0.00018] |
| MAL | 0 | 2 | 0.07986 | 0.10396 | -0.00043 [-0.00095, +0.00012] |
| No memory | 1 | 2 | 0.08027 | 0.10406 | — |
| Weighted mean | 1 | 2 | 0.08036 | 0.10416 | +0.00010 [-0.00003, +0.00024] |
| Earlier gated residual | 1 | 2 | 0.08022 | 0.10405 | -0.00001 [-0.00003, +0.00002] |
| MAC | 1 | 2 | 0.07898 | 0.10378 | -0.00028 [-0.00082, +0.00026] |
| MAG | 1 | 2 | 0.07922 | 0.10353 | -0.00053 [-0.00099, -0.00005] |
| MAL | 1 | 1 | 0.07942 | 0.10366 | -0.00040 [-0.00094, +0.00013] |

## Removing older events from the trained model

For MAC, MAG and MAL this removes only the older-event prefix; persistent tokens and memory processing of recent events remain. No model is retrained.

| arm | seed | with older events | without older events | difference [95% CI] |
|---|---:|---:|---:|---:|
| Weighted mean | 0 | 0.10442 | 0.10435 | +0.00007 [-0.00001, +0.00015] |
| Earlier gated residual | 0 | 0.10439 | 0.10440 | -0.00001 [-0.00002, +0.00000] |
| MAC | 0 | 0.10328 | 0.10404 | -0.00076 [-0.00125, -0.00024] |
| MAG | 0 | 0.10362 | 0.10392 | -0.00029 [-0.00068, +0.00010] |
| MAL | 0 | 0.10396 | 0.10418 | -0.00022 [-0.00043, -0.00000] |
| Weighted mean | 1 | 0.10416 | 0.10400 | +0.00016 [-0.00001, +0.00034] |
| Earlier gated residual | 1 | 0.10405 | 0.10405 | +0.00000 [-0.00003, +0.00003] |
| MAC | 1 | 0.10378 | 0.10371 | +0.00007 [-0.00049, +0.00063] |
| MAG | 1 | 0.10353 | 0.10394 | -0.00040 [-0.00081, +0.00003] |
| MAL | 1 | 0.10366 | 0.10384 | -0.00017 [-0.00035, +0.00001] |

## Approximate counted operations

PyTorch's FLOP counter on one 32-example batch padded to 200 older events. It omits some elementwise and optimizer operations; the total is the full pilot fine-tuning budget, not only the selected checkpoint.

| arm | train FLOPs/label | test FLOPs/request | full pilot training FLOPs |
|---|---:|---:|---:|
| No memory | 1.47e+07 | 4.89e+06 | 1.93e+12 |
| Weighted mean | 1.47e+07 | 4.9e+06 | 1.93e+12 |
| Earlier gated residual | 2.28e+07 | 8.67e+06 | 2.98e+12 |
| MAC | 1.84e+08 | 1.26e+08 | 2.41e+13 |
| MAG | 4.99e+07 | 2.08e+07 | 6.54e+12 |
| MAL | 6.2e+07 | 2.95e+07 | 8.12e+12 |

## Batched elapsed time

These are wall times on one local GPU run, not single-request latency benchmarks.

| arm | seed | training seconds | full-test seconds |
|---|---:|---:|---:|
| No memory | 0 | 4.7 | 1.0 |
| Weighted mean | 0 | 5.7 | 1.1 |
| Earlier gated residual | 0 | 11.7 | 3.3 |
| MAC | 0 | 74.1 | 30.3 |
| MAG | 0 | 64.0 | 25.1 |
| MAL | 0 | 88.8 | 37.3 |
| No memory | 1 | 4.7 | 0.9 |
| Weighted mean | 1 | 5.5 | 1.2 |
| Earlier gated residual | 1 | 11.8 | 3.3 |
| MAC | 1 | 73.9 | 29.9 |
| MAG | 1 | 63.4 | 24.5 |
| MAL | 1 | 88.4 | 38.2 |

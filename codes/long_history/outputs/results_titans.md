# Titans-style memory experiment

All arms fine-tune the same pretrained `S_G_w365_L10` checkpoint on 880,816 eligible labels per epoch, from the last training year. No-memory and weighted-mean controls run 3 epochs; neural memory runs 2. Validation selects the checkpoint. The test has 75,322 events from 8,774 users. The 95% paired bootstrap intervals resample users, conditional on the trained models; both fine-tuning seeds share the pretrained checkpoint.

## Results

| arm | seed | best epoch | validation NDCG@10 | test NDCG@10 | vs original baseline | train seconds | test seconds |
|---|---:|---:|---:|---:|---:|---:|---:|
| Original SASRec | — | 25 | 0.08185 | 0.10380 | — | — | — |
| none | 0 | 3 | 0.08187 | 0.10576 | +0.00195 [+0.00121, +0.00270] | 96.0 | 0.9 |
| mean | 0 | 3 | 0.08269 | 0.10663 | +0.00282 [+0.00206, +0.00360] | 112.4 | 1.2 |
| titans | 0 | 2 | 0.08203 | 0.10634 | +0.00253 [+0.00177, +0.00332] | 157.2 | 3.3 |
| none | 1 | 3 | 0.08163 | 0.10588 | +0.00208 [+0.00131, +0.00288] | 118.1 | 0.9 |
| mean | 1 | 3 | 0.08270 | 0.10680 | +0.00300 [+0.00220, +0.00379] | 115.8 | 1.2 |
| titans | 1 | 2 | 0.08206 | 0.10617 | +0.00236 [+0.00156, +0.00313] | 157.2 | 3.4 |

## Matched differences

| comparison | seed | difference [95% user-bootstrap CI] |
|---|---:|---:|
| mean minus no-memory control | 0 | +0.00087 [+0.00053, +0.00123] |
| mean with vs without older history | 0 | +0.00245 [+0.00197, +0.00298] |
| titans minus no-memory control | 0 | +0.00058 [-0.00001, +0.00115] |
| titans with vs without older history | 0 | -0.00184 [-0.00236, -0.00132] |
| mean minus no-memory control | 1 | +0.00092 [+0.00055, +0.00128] |
| mean with vs without older history | 1 | +0.00223 [+0.00171, +0.00271] |
| titans minus no-memory control | 1 | +0.00029 [-0.00027, +0.00087] |
| titans with vs without older history | 1 | -0.00203 [-0.00252, -0.00153] |

## Post-hoc validation ablation

| arm | seed | with older history | without older history | difference [95% CI] |
|---|---:|---:|---:|---:|
| mean | 0 | 0.08269 | 0.08075 | +0.00194 [+0.00077, +0.00312] |
| titans | 0 | 0.08203 | 0.08313 | -0.00110 [-0.00256, +0.00039] |
| mean | 1 | 0.08270 | 0.08146 | +0.00124 [+0.00011, +0.00244] |
| titans | 1 | 0.08206 | 0.08345 | -0.00138 [-0.00277, +0.00016] |

## By history length

| preceding older events | seed | targets | titans | no memory | difference [95% CI] |
|---|---:|---:|---:|---:|---:|
| 0 | 0 | 5884 | 0.22301 | 0.21713 | +0.00588 [+0.00329, +0.00863] |
| 0 | 1 | 5884 | 0.22332 | 0.21929 | +0.00403 [+0.00168, +0.00656] |
| 1–49 | 0 | 19396 | 0.15640 | 0.15554 | +0.00086 [-0.00050, +0.00225] |
| 1–49 | 1 | 19396 | 0.15720 | 0.15550 | +0.00171 [+0.00038, +0.00301] |
| 50–199 | 0 | 17488 | 0.09274 | 0.09268 | +0.00006 [-0.00109, +0.00131] |
| 50–199 | 1 | 17488 | 0.09277 | 0.09337 | -0.00060 [-0.00179, +0.00061] |
| 200+ | 0 | 32554 | 0.06272 | 0.06299 | -0.00027 [-0.00097, +0.00045] |
| 200+ | 1 | 32554 | 0.06179 | 0.06254 | -0.00076 [-0.00139, -0.00010] |

## Approximate counted operations

PyTorch FLOP counter, one 32-example batch padded to 200 older events; excludes uncounted elementwise and optimizer operations. Total is the full run's added fine-tuning budget, not just the kept checkpoint.

| arm | train FLOPs/label | test FLOPs/request | total added training FLOPs |
|---|---:|---:|---:|
| none | 1.47e+07 | 4.89e+06 | 3.88e+13 |
| mean | 1.47e+07 | 4.9e+06 | 3.89e+13 |
| titans | 2.28e+07 | 8.67e+06 | 4.01e+13 |

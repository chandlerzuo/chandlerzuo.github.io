## Blend gain by window and form (test, lambda chosen on validation)

| model | window | form | lambda | test gain | in-sample 2015 gain (best lambda) |
|---|---|---|---|---|---|
| A | out | cos | 1 | +0.0007 [+0.0004, +0.0010] | +0.0001 |
| A | out | dot | 0.25 | +0.0001 [-0.0001, +0.0002] | +0.0000 |
| A | in | cos | 2 | +0.0020 [+0.0015, +0.0025] | +0.0042 |
| A | in | dot | 0.5 | +0.0003 [+0.0001, +0.0006] | +0.0001 |
| A_noID | out | cos | 1 | +0.0001 [-0.0002, +0.0005] |  |
| A_noID | out | dot | 0.25 | -0.0005 [-0.0008, -0.0001] |  |
| A_noID | in | cos | 0.5 | +0.0003 [+0.0000, +0.0005] |  |
| A_noID | in | dot | 0.25 | -0.0009 [-0.0012, -0.0005] |  |
| L50 | out | cos | 0.25 | +0.0000 [-0.0001, +0.0002] |  |
| L50 | out | dot | 0 | +0.0000 [+0.0000, +0.0000] |  |
| L50 | in | cos | 0.1 | -0.0000 [-0.0001, +0.0001] |  |
| L50 | in | dot | 0 | +0.0000 [+0.0000, +0.0000] |  |
| L800 | in | cos | 0.25 | +0.0001 [-0.0001, +0.0003] |  |
| L800 | in | dot | 0.1 | +0.0001 [-0.0002, +0.0004] |  |

user vectors (A): centred cosine with own mean liked-item embedding 0.528 vs other user's 0.0005 (153,454 users with >= 20 liked items); by activity 0.550 / 0.515 / 0.462

## Which normalisation helps (A, events in its window, test, lambda chosen on validation)

| form | lambda | test gain |
|---|---|---|
| dot | 0.5 | +0.0003 [+0.0001, +0.0006] |
| hist_norm | 1 | +0.0007 [+0.0003, +0.0010] |
| cand_norm | 2 | +0.0016 [+0.0012, +0.0021] |
| cos | 2 | +0.0020 [+0.0015, +0.0025] |

## Retrained output heads

| head | Spearman(norm, popularity) | val NDCG@10 | test NDCG@10 | vs A | returning | new | blend gain (val lambda) |
|---|---|---|---|---|---|---|---|
| h.e_i | -0.88 | 0.0506 | 0.0686 | - | - | - | +0.0020 [+0.0015, +0.0025] (lambda=2) |
| + item bias | -0.86 | 0.0517 | 0.0694 | +0.0009 [+0.0004, +0.0014] | +0.0009 [+0.0003, +0.0016] | +0.0008 [-0.0000, +0.0016] | +0.0027 [+0.0020, +0.0033] (lambda=4) |
| + cosine term | -0.03 | 0.0546 | 0.0673 | -0.0013 [-0.0023, -0.0003] | +0.0005 [-0.0007, +0.0017] | -0.0035 [-0.0051, -0.0019] | +0.0009 [+0.0005, +0.0014] (lambda=1) |
| + cosine + bias | -0.04 | 0.0566 | 0.0688 | +0.0002 [-0.0008, +0.0011] | +0.0024 [+0.0012, +0.0037] | -0.0025 [-0.0041, -0.0009] | +0.0010 [+0.0006, +0.0015] (lambda=1) |

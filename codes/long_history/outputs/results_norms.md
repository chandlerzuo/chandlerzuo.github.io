| arm | test NDCG@10 | item part | rating part | time-gap part | position part | item share of token norm |
|---|---|---|---|---|---|---|
| RoPE-RT, at initialisation | – | 0.40 | 8.00 | 8.00 | – | 0.04 |
| RoPE-RT | 0.0658 | 0.97 | 6.13 | 5.81 | 0.00 | 0.11 |
| + rating / time-gap tables start at std 0.05 | 0.1056 | 0.87 | 0.22 | 0.23 | 0.00 | 0.94 |
| + untied input / output item tables | 0.0946 | 2.85 | 3.93 | 4.38 | 0.00 | 0.44 |
|   (untied output table norm 0.82) | | | | | | |
| + item embeddings scaled by sqrt(d) | 0.1035 | 7.02 | 4.45 | 4.35 | 0.00 | 0.75 |
| SASRec | 0.1038 | 6.31 | 0.00 | 0.00 | 3.79 | 0.86 |

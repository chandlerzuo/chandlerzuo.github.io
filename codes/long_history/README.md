# Long user histories: memory in the weights vs memory in the input

Experiments behind the blog post comparing two ways a recommender can use a user's long-term
history, on MovieLens-32M (32.0M ratings, 200,948 users, 1995 - Oct 2023):

* **A, parametric memory.** Recurring training: one chronological pass over all 28 years of
  labels, month by month; each example reads only the last 10 events, and long-term
  information lives in a per-user ID embedding learned by SGD.
* **B, in-context memory.** Train from scratch on a short label window (e.g. the last year),
  but each example reads the last L (up to 800) events; no user ID.

Headline (test NDCG@10): A 0.0686, B 0.0553; A without the user ID 0.0704; all labels with
L = 50 0.0723; best arm, a 17% random subsample of the last 4 years with L = 50, 0.0815. Full
table: `outputs/results.md`.

Both see the same raw events. Every arm uses the same next-item model (2-layer causal
transformer, d = 64, item + rating + time-gap tokens, RoPE, banded attention so the model reads
exactly the last L events, tied full softmax over 22,448 items).

**Protocol.** Training labels are events before 2022-12-01; Dec 2022 is validation; models are
frozen and tested on 2023 next-item prediction (<= 10 sampled events per user; 75,322 events from
8,774 users, 3,419 of them new). At test time every arm reads the user's true history up to the
event. Metric: NDCG@10 over the full catalog, excluding items the user already rated. CIs:
user-cluster bootstrap.

**Equal compute.** 'stream' arms make one chronological pass over all labels (31M label
passes). 'shuffle' arms train from scratch on their window for the same 31M label passes
(1 year: 34 epochs; 4 years: 6), keeping the best of ~30 validation checks. An earlier version
with early stopping (patience 2, then 5) badly understated the short-window arms: validation
climbs slowly with long plateaus, and early stopping quit inside them.

**Control.** ~915k labels (the size of the 1-year window) subsampled at random from the last
1 year, 4 years or 28 years, two seeds each; inputs still read the full history.

**Tuning and diagnostics.** The user-embedding row-wise Adagrad learning rate was picked on
validation on a 4-year stream with L = 10 (0.05 / 0.2 / 1.0 -> val NDCG@10 .0359 / .0355 / .0366;
no ID .0363); 1.0 is used everywhere. On a 4-year stream, L = 800 was unchanged by the number of
targets per segment (100 vs 800) or by an ALiBi recency bias; neither is in the final code.
Batches are capped at 8,192 prediction positions: each materialises a 22,448-wide logit row,
and uncapped batches made the MPS allocator grow past physical memory.

**Follow-up: long history at inference only** (`run_followup.sh`, post section 8). On top of
`ID, 28y, 1 ep, L=10`: widen attention to L' events (with or without RoPE position
interpolation, `infer_long.py`); plus fine-tuning it on the last year at L = 10 / 50 / 200 with
user vectors frozen, where L = 10 is the control. Result: widening hurts at every L'
(0.0686 -> 0.0523 at 50); fine-tuning gains (+0.0090 after 11 epochs) come from the extra
training, not from the longer history (L = 50 is 0.0011 below the L = 10 control).
`infer_long.py` also computes the retrieval blend used by the relevance-vs-popularity draft.
Tables: `outputs/results_followup.md`.

**Arm names.** Arms are named by four settings: user ID or not, years of training labels,
epochs, and history length L, e.g. `ID, 28y, 1 ep, L=10` (internal name `U_wall_L10`) or
`no ID, 1y, 34 ep, L=800` (`G_w365_L800`). `flops.py:tag()` maps a run's config to its name.

**1-epoch versions and SASRec** (`run_scaling.sh`). Every windowed arm also has a 1-epoch
version (`*_e1`), which separates the effect of the label window from the effect of extra
epochs. The `S_*` arms repeat the main arms with a SASRec-style architecture (`train.py --arch
sasrec`: item-only tokens, learned absolute positions, one head, full causal attention over at
most L events, trained on chunks of L consecutive events with a loss at every position), same
data, loss and budgets.

**FLOPs** (`flops.py`). Training and per-request inference FLOPs are computed analytically from
each arm's exact training segments (projections 24 d^2 per token and layer, 4d per attended
pair, 2dV per softmax row, training = 3x forward, counted up to the kept checkpoint).
`analyze_scaling.py` plots test NDCG@10 against both (fig9, fig10) and draws the grids (fig1).

**Relevance vs popularity draft** (`blog/_drafts/`; `probe_blend.py`, `decomp_blend.py`,
`analyze_probe.py`, heads via `train.py --head`). A training-free cosine retrieval score added
to the logits helps because it divides by the candidate's norm, which a logit h . e_i cannot do;
item norms encode popularity (Spearman -0.88). Tables: `outputs/results_probe.md`; figures
`outputs/rp_fig*.png`.

**Data source.** grouplens.org was unreachable from the machine used, so `run_all.sh` fetches
`ratings.csv` from a Hugging Face mirror; `prep.py` asserts the official row and user counts.

```
long_history/
├── run_all.sh          # download -> prep -> train every arm -> figures -> run_followup.sh
├── run_followup.sh     # inference-only variants, fine-tunes, relevance/popularity probes
├── run_scaling.sh      # 1-epoch versions, SASRec arms, FLOPs scaling view
├── code/
│   ├── prep.py         # ratings.csv -> data/events.npz (time-ordered per-user arrays)
│   ├── train.py        # one arm: --L, --window, --uid, --regime stream|shuffle
│   ├── eval_trunc.py   # long-history models evaluated with shorter histories at test time
│   ├── analyze.py      # tables (outputs/results.md) and fig2-6
│   ├── infer_long.py   # follow-up: long history at inference only, on top of A
│   ├── probe_blend.py  # follow-up: is the blend representable / learned? (windows, forms)
│   ├── decomp_blend.py # follow-up: which normalisation helps; norm vs popularity
│   ├── analyze_probe.py  # relevance-vs-popularity draft: tables and rp_fig*
│   ├── flops.py        # analytic training / inference FLOPs and arm names
│   ├── analyze_scaling.py  # NDCG vs FLOPs (fig9, fig10), grids (fig1), epoch and SASRec tables
│   └── analyze_infer.py  # follow-up tables (outputs/results_followup.md) and fig7-8
├── data/               # NOT committed (raw data, logs, per-arm results, checkpoints)
└── outputs/            # fig*.png and results.md are committed (the post embeds them)
```

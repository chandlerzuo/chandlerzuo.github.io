"""Preprocess MovieLens-32M into per-user, time-ordered event arrays.

Output: data/events.npz with CSR-style arrays
  user_ptr[u]..user_ptr[u+1]  -> events of user u, sorted by time
  item   : 0 = pad, 1 = out-of-vocabulary, 2.. = items with >= MIN_COUNT pre-test ratings
  rating : 1..10 (half stars * 2)
  ts     : unix seconds
  gap    : bucketed log2 gap (in hours) to the user's previous event, 0 = first event
plus the split timestamps used by every experiment.
"""
import sys
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw" / "ratings.csv"
OUT = ROOT / "data" / "events.npz"

T_VAL = int(pd.Timestamp("2022-12-01").timestamp())   # labels before this: training
T_TEST = int(pd.Timestamp("2023-01-01").timestamp())  # Dec 2022: validation; 2023: test
MIN_COUNT = 20
SEED = 0


def main():
    r = pd.read_csv(RAW, dtype={"userId": np.int32, "movieId": np.int32,
                                "rating": np.float32, "timestamp": np.int64})
    # Sanity check against the official ml-32m README.
    assert len(r) == 32_000_204, len(r)
    assert r.userId.nunique() == 200_948
    print(f"{len(r):,} ratings, {r.userId.nunique():,} users, {r.movieId.nunique():,} movies")

    # The file is sorted by (user, movieId); many ratings share a timestamp (bulk rating),
    # so break ties randomly to avoid leaking movieId order into the sequence.
    rng = np.random.default_rng(SEED)
    r["tie"] = rng.random(len(r))
    r = r.sort_values(["userId", "timestamp", "tie"], kind="stable").reset_index(drop=True)

    pre = r[r.timestamp < T_VAL]
    counts = pre.movieId.value_counts()
    vocab = counts[counts >= MIN_COUNT].index.values
    item_map = pd.Series(np.arange(2, len(vocab) + 2, dtype=np.int32), index=vocab)
    item = item_map.reindex(r.movieId.values).fillna(1).astype(np.int32).values
    print(f"vocab: {len(vocab):,} items; OOV share of all events {np.mean(item == 1):.3%}, "
          f"of test events {np.mean(item[r.timestamp.values >= T_TEST] == 1):.3%}")

    uid = r.userId.values
    _, user_idx = np.unique(uid, return_inverse=True)
    n_users = user_idx.max() + 1
    user_ptr = np.zeros(n_users + 1, dtype=np.int64)
    np.add.at(user_ptr, user_idx + 1, 1)
    user_ptr = np.cumsum(user_ptr)

    ts = r.timestamp.values
    gap_h = np.maximum(np.diff(ts, prepend=ts[0]), 0) / 3600.0  # <0 only at user boundaries
    gap = np.clip(np.floor(np.log2(gap_h + 1.0)) + 1, 1, 17).astype(np.int8)  # 1..17
    gap[user_ptr[:-1]] = 0  # first event of each user

    rating = np.round(r.rating.values * 2).astype(np.int8)
    np.savez(OUT, user_ptr=user_ptr, item=item, rating=rating, ts=ts, gap=gap,
             n_items=len(vocab) + 2, t_val=T_VAL, t_test=T_TEST)
    print(f"wrote {OUT}: {n_users:,} users, {len(item):,} events")


if __name__ == "__main__":
    sys.exit(main())

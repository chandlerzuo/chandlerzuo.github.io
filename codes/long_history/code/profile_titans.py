"""Approximate arithmetic cost using PyTorch's operator FLOP counter on one batch.

The counter does not cover every elementwise operation or the optimizer. A batch
with 200 old events is used so chunked memory is fully exercised. Estimates are
not measured GPU throughput and should not be called exact model FLOPs.
"""
import json

import numpy as np
import torch
import torch.nn.functional as F
from torch.utils.flop_counter import FlopCounterMode

from train import Events
from titans_experiment import HistoryModel, batch_data


def main():
    torch.set_num_threads(2)
    ev = Events()
    idx = np.arange(len(ev.ts))
    candidates = np.flatnonzero((ev.ts >= ev.t_val - 365 * 86400) & (ev.ts < ev.t_val)
                                & (idx > ev.ustart) & (ev.item >= 2))
    tg = np.random.default_rng(0).choice(candidates, size=32, replace=False)
    assert (tg - ev.ustart[tg] - 10 >= 200).any(), "batch must exercise all 200 history slots"
    batch = batch_data(ev, tg, 200, "cpu", 10)
    out = {}
    for mode in ("none", "mean", "titans"):
        model = HistoryModel(ev, mode)
        model.train()
        with FlopCounterMode(display=False) as counter:
            scores = model(*batch)
            F.cross_entropy(scores, torch.tensor(ev.item[tg])).backward()
        train = counter.get_total_flops() / len(tg)
        model.eval()
        with torch.no_grad(), FlopCounterMode(display=False) as counter:
            model(*batch)
        inference = counter.get_total_flops() / len(tg)
        out[mode] = {"counted_train_flops_per_label": train,
                     "counted_test_flops_per_request": inference,
                     "five_epochs_at_65536_train_labels": train * 5 * 65536}
    print(json.dumps(out, indent=2))


if __name__ == "__main__":
    main()

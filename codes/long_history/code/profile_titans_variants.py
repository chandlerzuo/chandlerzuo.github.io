"""Count supported PyTorch operations in a representative MAC/MAG/MAL batch."""
import json

import numpy as np
import torch
import torch.nn.functional as F
from torch.utils.flop_counter import FlopCounterMode

from titans_experiment import batch_data
from titans_variants import TitansVariants
from train import Events


def main():
    torch.set_num_threads(2)
    ev = Events()
    idx = np.arange(len(ev.ts))
    candidates = np.flatnonzero((ev.ts >= ev.t_val - 365 * 86400) & (ev.ts < ev.t_val)
                                & (idx > ev.ustart) & (ev.item >= 2))
    tg = np.random.default_rng(0).choice(candidates, size=32, replace=False)
    assert (tg - ev.ustart[tg] - 10 >= 200).any()
    batch = batch_data(ev, tg, 200, "cpu", 10)
    out = {}
    for mode in ("mac", "mag", "mal"):
        model = TitansVariants(ev, mode)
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
                     "parameters": sum(p.numel() for p in model.parameters()),
                     "extra_parameters": sum(p.numel() for n, p in model.named_parameters()
                                             if not n.startswith("rec."))}
    print(json.dumps(out, indent=2))


if __name__ == "__main__":
    main()

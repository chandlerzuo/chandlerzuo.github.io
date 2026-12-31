"""Post-hoc validation ablation of trained memory arms (no retraining)."""
import argparse
import json

import numpy as np
import torch

from analyze_titans import gain, interval
from titans_experiment import HistoryModel, evaluate
from train import Events, RES, metrics


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--prefix", default="tt_full")
    p.add_argument("--batch", type=int, default=256)
    args = p.parse_args()
    device = torch.device("mps" if torch.backends.mps.is_available() else "cpu")
    ev = Events()
    targets = ev.eval_targets(ev.t_val, ev.t_test, 5, seed=1)
    users = ev.uidx[targets]
    results = {}
    for seed in (0, 1):
        for mode in ("mean", "titans"):
            name = f"{args.prefix}_{mode}_s{seed}"
            checkpoint = torch.load(RES / f"{name}.pt", map_location=device, weights_only=False)
            cfg = checkpoint["config"]
            model = HistoryModel(ev, mode, cfg["history"], cfg["chunk"], cfg["unroll"]).to(device)
            model.load_state_dict(checkpoint["state"])
            with_history = evaluate(model, ev, targets, device, args.batch)
            without_history = evaluate(model, ev, targets, device, args.batch, history=0)
            diff = gain(with_history) - gain(without_history)
            lo, hi = interval(diff, users)
            results[name] = {"with_history": metrics(with_history),
                             "without_history": metrics(without_history),
                             "difference": float(diff.mean()), "ci95": [float(lo), float(hi)]}
    print(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()

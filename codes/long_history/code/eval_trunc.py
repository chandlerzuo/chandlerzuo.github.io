"""Test-time truncation: evaluate trained long-history models while feeding them only the
last L' events at serving time. Writes data/results/truncation.json."""
import json
import sys
from pathlib import Path

import numpy as np
import torch

sys.path.insert(0, str(Path(__file__).resolve().parent))  # our own code dir (not data)
from train import RES, Events, Rec, evaluate, metrics  # noqa: E402

ARMS = {"G_w365_L800": (800, False), "G_wall_L800": (800, False), "U_wall_L800": (800, True),
        "S_G_w365_L800": (800, False), "S_G_wall_L800": (800, False), "S_U_wall_L800": (800, True)}
CUTS = [10, 25, 50, 100, 200, 400, 800]


def main():
    device = torch.device("mps" if torch.backends.mps.is_available() else "cpu")
    ev = Events()
    test = ev.eval_targets(ev.t_test, 2**62, 10, seed=2)
    path = RES / "truncation.json"
    out = json.load(open(path)) if path.exists() else {}
    for name, (L, uid) in ARMS.items():
        if name in out:
            continue
        p = RES / f"{name}.pt"
        if not p.exists():
            continue
        arch = json.load(open(RES / f"{name}.json")).get("arch", "ours")
        model = Rec(ev.n_items, ev.n_users, L, uid, arch=arch).to(device)
        ck = torch.load(p, map_location=device, weights_only=False)
        model.load_state_dict(ck["state"])
        if uid:
            model.U = ck["U"]
        out[name] = {}
        for c in CUTS:
            out[name][str(c)] = metrics(evaluate(model, ev, test, c, device))["ndcg10"]
            print(name, c, out[name][str(c)], flush=True)
    json.dump(out, open(RES / "truncation.json", "w"), indent=1)


if __name__ == "__main__":
    main()

"""Follow-up: take models trained with a short history (approach A) and give them a long
history at inference time only, with no retraining. Three ways to do it:

  naive   widen the attention band to the last L' events (L' > trained L) and keep positions
  pi      same, but compress rotary positions by L / L' (position interpolation, as in LLM
          context extension) so attention never sees a distance larger than in training
  blend   keep the model as trained and add a training-free retrieval score from the events
          the model cannot see (older than the last L): score_i += lambda * cos(e_i, q), where q
          is the mean normalised embedding of those older items (all of them, or only the
          ones rated >= 4 stars), using the model's own item embeddings

Settings (L', lambda) are chosen on the Dec 2022 validation set; test curves are reported in
full. Writes data/results/infer_long.json (curves) and infer_*.npz (per-target test ranks).
"""
import json
import sys
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F

sys.path.insert(0, str(Path(__file__).resolve().parent))  # our own code dir (not data)
from train import RES, Events, Rec, evaluate, metrics  # noqa: E402

MODELS = {"A": ("U_wall_L10", 10, True),         # ID, 28y, 1 ep, L=10
          "A_noID": ("G_wall_L10", 10, False),   # no ID, 28y, 1 ep, L=10
          "L50": ("G_wall_L50", 50, False),      # no ID, 28y, 1 ep, L=50
          "S_A": ("S_U_wall_L10", 10, True),     # SASRec versions
          "S_L50": ("S_G_wall_L50", 50, False)}
SERVE = [10, 25, 50, 100, 200, 400, 800]
LAMBDAS = [0.0, 0.25, 0.5, 1.0, 2.0, 4.0, 8.0]
LONG = 800  # events visible to the blend


def ndcg(r):
    return float(np.where(r < 10, 1 / np.log2(r + 2), 0).mean())


def load(name, L, uid, device, ev):
    j = json.load(open(RES / f"{name}.json"))
    model = Rec(ev.n_items, ev.n_users, L, uid, head=j.get("head", "dot"),
                arch=j.get("arch", "ours")).to(device)
    ck = torch.load(RES / f"{name}.pt", map_location=device, weights_only=False)
    model.load_state_dict(ck["state"])
    if uid:
        model.U = ck["U"]
    model.eval()
    return model


def blend_fn(L_train, liked_only):
    """Score variants for every lambda: model logits + lambda * retrieval score from the
    events older than the model's receptive field."""
    def fn(model, items, rat, gap, pad, users):
        h, _ = model.hidden(items, rat, gap, pad, users)  # band = L_train: last L_train only
        z = model.logits(h[:, -1])
        E = F.normalize(model.item.weight, dim=1)
        old = ~pad
        old[:, -L_train:] = False                         # what the model cannot see
        old &= items >= 2
        if liked_only:
            old &= rat >= 8                               # >= 4 stars
        w = old.float()
        q = (w[:, :, None] * E[items]).sum(1) / w.sum(1, keepdim=True).clamp(min=1)
        s = q @ E.T                                       # 0 when there is no older history
        return [z + lam * s for lam in LAMBDAS]
    return fn


def main():
    device = torch.device("mps" if torch.backends.mps.is_available() else "cpu")
    ev = Events()
    splits = {"val": ev.eval_targets(ev.t_val, ev.t_test, 5, seed=1),
              "test": ev.eval_targets(ev.t_test, 2**62, 10, seed=2)}
    out_path = RES / "infer_long.json"
    out = json.load(open(out_path)) if out_path.exists() else {}

    for key, (name, L, uid) in MODELS.items():
        model = load(name, L, uid, device, ev)
        res = out.setdefault(key, {})
        for split, tg in splits.items():
            # base model, then naive band widening and position interpolation
            for mode in ["naive", "pi"]:
                for Ls in [s for s in SERVE if s >= L]:
                    k = f"{split}/{mode}/{Ls}"
                    if k in res:
                        continue
                    model.set_L(Ls)
                    if model.arch == "sasrec":   # naive = older events share slot 0
                        model.pos_interp = mode == "pi"
                    else:
                        model.pos_scale = L / Ls if mode == "pi" else 1.0
                    r = evaluate(model, ev, tg, Ls, device)
                    res[k] = ndcg(r)
                    if split == "test":
                        np.save(RES / f"infer_{key}_{mode}_{Ls}.npy", r)
                    print(key, k, f"{res[k]:.4f}", flush=True)
                    json.dump(out, open(out_path, "w"), indent=1)
            model.set_L(L)
            model.pos_scale = 1.0
            model.pos_interp = False
            for liked in ([] if model.arch == "sasrec" else [False, True]):  # blend: draft post
                mode = "blend_liked" if liked else "blend_all"
                k0 = f"{split}/{mode}/{LAMBDAS[-1]}"
                if k0 in res:
                    continue
                R = evaluate(model, ev, tg, LONG, device, score_fn=blend_fn(L, liked))
                for lam, r in zip(LAMBDAS, R):
                    res[f"{split}/{mode}/{lam}"] = ndcg(r)
                    if split == "test":
                        np.save(RES / f"infer_{key}_{mode}_{lam}.npy", r)
                print(key, split, mode, {lam: round(res[f"{split}/{mode}/{lam}"], 4) for lam in LAMBDAS},
                      flush=True)
                json.dump(out, open(out_path, "w"), indent=1)
        base = res["test/naive/" + str(L)]  # noqa: F841
        print(f"[{key}] base test {base:.4f}  (trained arm {name}: "
              f"{json.load(open(RES / f'{name}.json'))['test']['ndcg10']:.4f})", flush=True)


if __name__ == "__main__":
    main()

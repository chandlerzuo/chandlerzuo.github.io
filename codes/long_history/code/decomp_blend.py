"""Which part of the cosine blend helps A? Split cos(e_i, mean e_j) into its two
normalisations, on the events A can see (its last 10):
  dot        (mean_j e_j)  . e_i         representable by h . e_i
  hist_norm  (mean_j ê_j)  . e_i         representable (pre-LN tokens are normalised)
  cand_norm  (mean_j e_j)  . ê_i         divides by |e_i|: not representable by h . e_i
  cos        (mean_j ê_j)  . ê_i         the blend used in the post
Also reports how the item norm |e_i| relates to item popularity.
Writes data/results/decomp_blend.json."""
import json
import sys
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F

sys.path.insert(0, str(Path(__file__).resolve().parent))  # our own code dir (not data)
from infer_long import load, ndcg  # noqa: E402
from train import RES, Events, evaluate  # noqa: E402

LAMBDAS = [0.0, 0.25, 0.5, 1.0, 2.0, 4.0, 8.0]
FORMS = ["dot", "hist_norm", "cand_norm", "cos"]
MODELS = {"A": ("U_wall_L10", 10, True), "A_noID": ("G_wall_L10", 10, False),
          "A_bias": ("H_dot_bias", 10, True), "A_cos": ("H_dot_cos", 10, True),
          "A_cos_bias": ("H_dot_cos_bias", 10, True)}


def fn(model, items, rat, gap, pad, users):
    h, _ = model.hidden(items, rat, gap, pad, users)
    z = model.logits(h[:, -1])
    E = model.item.weight
    En = F.normalize(E, dim=1)
    m = ((~pad) & (items >= 2) & (rat >= 8)).float()   # liked events in the input (last 10)
    n = m.sum(1, keepdim=True).clamp(min=1)
    q_raw = (m[:, :, None] * E[items]).sum(1) / n
    q_nrm = (m[:, :, None] * En[items]).sum(1) / n
    sc = {"dot": q_raw @ E.T, "hist_norm": q_nrm @ E.T, "cand_norm": q_raw @ En.T, "cos": q_nrm @ En.T}
    return [z + lam * sc[f] for f in FORMS for lam in LAMBDAS]


def main():
    device = torch.device("mps" if torch.backends.mps.is_available() else "cpu")
    ev = Events()
    splits = {"val": ev.eval_targets(ev.t_val, ev.t_test, 5, seed=1),
              "test": ev.eval_targets(ev.t_test, 2**62, 10, seed=2)}
    out = {}
    for key, (name, L, uid) in MODELS.items():
        if not (RES / f"{name}.pt").exists():
            continue
        model = load(name, L, uid, device, ev)
        res = out.setdefault(key, {})
        for split, tg in splits.items():
            R = evaluate(model, ev, tg, L, device, score_fn=fn)
            for k, f in enumerate(FORMS):
                res[f"{split}/{f}"] = [ndcg(R[k * len(LAMBDAS) + i]) for i in range(len(LAMBDAS))]
                if split == "test":
                    np.save(RES / f"decomp_{key}_{f}.npy", R[k * len(LAMBDAS):(k + 1) * len(LAMBDAS)])
            print(key, split, {f: [round(x, 4) for x in res[f"{split}/{f}"]] for f in FORMS}, flush=True)
        norms = model.item.weight.detach().norm(dim=1).cpu().numpy()[2:]
        pop = np.bincount(ev.item[(ev.ts < ev.t_val) & (ev.item >= 2)], minlength=ev.n_items)[2:]
        r = np.corrcoef(np.argsort(np.argsort(norms)), np.argsort(np.argsort(pop)))[0, 1]
        res["norm_pop_spearman"] = float(r)
        print(key, "Spearman(|e_i|, popularity) =", round(r, 3), flush=True)
    json.dump(out, open(RES / "decomp_blend.json", "w"), indent=1)


if __name__ == "__main__":
    main()

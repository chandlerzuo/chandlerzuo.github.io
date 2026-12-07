"""Why can't the trained model learn the retrieval-blend score by itself?

The blend adds  lambda * sim(e_i, mean_j e_j)  to the logit of item i, where j runs over a
window of the user's past events. A model with attention over that window could produce
  h  ~  lambda * mean_j e_j    (one head with constant attention, value/output ~ identity)
and since logits are h . e_i, it would get  lambda * e_i . mean_j e_j  -- the *dot-product*
form exactly. The cosine form divides by |e_i| (and |mean|), which a logit linear in e_i
cannot do. So the experiment varies:

  window  'out': events older than the model's receptive field (it cannot see them)
          'in' : events inside its receptive field (it could have learned the blend)
  sim     'cos': cosine (not representable),  'dot': raw dot product (representable)

for models trained at L = 10 (A, with and without user ID), 50 and 800; lambda is chosen on
validation. Two further probes on A:
  * user vectors: is theta_u aligned with the mean embedding of the user's history?
  * in-sample: does the blend also help on 2015 events, which A was trained on?
Writes data/results/probe_blend.json.
"""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import torch
import torch.nn.functional as F

sys.path.insert(0, str(Path(__file__).resolve().parent))  # our own code dir (not data)
from infer_long import load, ndcg  # noqa: E402
from train import RES, Events, evaluate  # noqa: E402

MODELS = {"A": ("U_wall_L10", 10, True), "A_noID": ("G_wall_L10", 10, False),
          "L50": ("G_wall_L50", 50, False), "L800": ("G_wall_L800", 800, False)}
LAMBDAS = [0.0, 0.1, 0.25, 0.5, 1.0, 2.0, 4.0]
LONG = 800
VARIANTS = [(w, s) for w in ["out", "in"] for s in ["cos", "dot"]]


def probe_fn(L_train, variants):
    def fn(model, items, rat, gap, pad, users):
        h, _ = model.hidden(items, rat, gap, pad, users)
        z = model.logits(h[:, -1])
        E = model.item.weight
        En = F.normalize(E, dim=1)
        valid = (~pad) & (items >= 2) & (rat >= 8)        # liked (>= 4 stars) past events
        T = items.shape[1]
        inside = torch.zeros_like(valid)
        inside[:, T - min(L_train, T):] = True
        outs = []
        for w, s in variants:
            m = (valid & ~inside) if w == "out" else (valid & inside)
            wt = m.float()
            n = wt.sum(1, keepdim=True).clamp(min=1)
            if s == "cos":
                q = (wt[:, :, None] * En[items]).sum(1) / n
                sc = q @ En.T
            else:
                q = (wt[:, :, None] * E[items]).sum(1) / n
                sc = q @ E.T
            outs += [z + lam * sc for lam in LAMBDAS]
        return outs
    return fn


def user_probe(model, ev):
    """Cosine between each user's learned vector and the mean embedding of the items the user
    liked before the cutoff, vs the same for a random other user's mean (null)."""
    E = model.item.weight.detach().cpu().numpy()
    pre = ev.ts < ev.t_val
    liked = pre & (ev.rating >= 8) & (ev.item >= 2)
    cnt = np.bincount(ev.uidx[liked], minlength=ev.n_users)
    S = np.zeros((ev.n_users, E.shape[1]))
    np.add.at(S, ev.uidx[liked], E[ev.item[liked]])
    keep = cnt >= 20
    M = S[keep] / cnt[keep, None]
    U = model.U[keep]
    M = M - M.mean(0)  # remove the component common to all users
    U = U - U.mean(0)
    cos = lambda a, b: (a * b).sum(1) / (np.linalg.norm(a, axis=1) * np.linalg.norm(b, axis=1) + 1e-12)
    rng = np.random.default_rng(0)
    own = cos(U, M)
    other = cos(U, M[rng.permutation(len(M))])
    n_upd = np.bincount(ev.uidx[pre], minlength=ev.n_users)[keep]
    # how much of the user vector the history mean explains, by activity
    out = {"n_users": int(keep.sum()), "cos_own_mean": float(own.mean()),
           "cos_other_mean": float(other.mean()),
           "norm_U_mean": float(np.linalg.norm(model.U[keep], axis=1).mean())}
    for lo, hi in [(20, 100), (100, 500), (500, 10**9)]:
        sel = (n_upd >= lo) & (n_upd < hi)
        out[f"cos_own_{lo}-{hi}"] = float(own[sel].mean())
    return out


def main():
    device = torch.device("mps" if torch.backends.mps.is_available() else "cpu")
    ev = Events()
    t2015 = int(pd.Timestamp("2015-01-01").timestamp()), int(pd.Timestamp("2016-01-01").timestamp())
    splits = {"val": ev.eval_targets(ev.t_val, ev.t_test, 5, seed=1),
              "test": ev.eval_targets(ev.t_test, 2**62, 10, seed=2)}
    path = RES / "probe_blend.json"
    out = json.load(open(path)) if path.exists() else {}
    for key, (name, L, uid) in MODELS.items():
        if key in out:
            continue
        model = load(name, L, uid, device, ev)
        variants = [v for v in VARIANTS if not (v[0] == "out" and L >= LONG)]
        res = {}
        sp = dict(splits)
        if key == "A":
            sp["in2015"] = ev.eval_targets(*t2015, 5, seed=3)  # labels A was trained on
        for split, tg in sp.items():
            R = evaluate(model, ev, tg, LONG, device, score_fn=probe_fn(L, variants))
            k = 0
            for w, s in variants:
                res[f"{split}/{w}/{s}"] = [ndcg(R[k + i]) for i in range(len(LAMBDAS))]
                if split == "test":
                    np.save(RES / f"probe_{key}_{w}_{s}.npy", R[k:k + len(LAMBDAS)])
                k += len(LAMBDAS)
            print(key, split, {f"{w}/{s}": [round(x, 4) for x in res[f"{split}/{w}/{s}"]]
                               for w, s in variants}, flush=True)
        if uid:
            res["user_probe"] = user_probe(model, ev)
            print(key, res["user_probe"], flush=True)
        out[key] = res
        json.dump(out, open(path, "w"), indent=1)


if __name__ == "__main__":
    main()

"""Tables for 'why can't A learn the retrieval blend?' (post section 8). Reads
probe_blend.json, decomp_blend.json and the per-target rank files; prints markdown.
Blend weights are chosen on validation; CIs are user-cluster bootstrap of paired differences."""
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))  # our own code dir
from analyze import RES, cluster_boot, load, meta, ndcg  # noqa: E402

P_LAM = [0.0, 0.1, 0.25, 0.5, 1.0, 2.0, 4.0]          # probe_blend.py
D_LAM = [0.0, 0.25, 0.5, 1.0, 2.0, 4.0, 8.0]          # decomp_blend.py


def main():
    t, _ = load("U_wall_L10")
    m = meta(t)
    u, ret = m["user"], m["n_pre"] > 0

    def ci(d, msk=None):
        msk = np.ones(len(d), bool) if msk is None else msk
        lo, hi = cluster_boot(d[msk], u[msk])
        return f"{d[msk].mean():+.4f} [{lo:+.4f}, {hi:+.4f}]"

    P = json.load(open(RES / "probe_blend.json"))
    print("## Blend gain by window and form (test, lambda chosen on validation)\n")
    print("| model | window | form | lambda | test gain | in-sample 2015 gain (best lambda) |")
    print("|---|---|---|---|---|---|")
    for key in ["A", "A_noID", "L50", "L800"]:
        for w in ["out", "in"]:
            for f in ["cos", "dot"]:
                k = f"{w}/{f}"
                if f"val/{k}" not in P[key]:
                    continue
                i = int(np.argmax(P[key][f"val/{k}"]))
                R = np.load(RES / f"probe_{key}_{w}_{f}.npy")
                d = ndcg(R[i]) - ndcg(R[0])
                ins = ""
                if f"in2015/{k}" in P[key]:
                    v = P[key][f"in2015/{k}"]
                    ins = f"{max(v) - v[0]:+.4f}"
                print(f"| {key} | {w} | {f} | {P_LAM[i]:g} | {ci(d)} | {ins} |")
    up = P["A"]["user_probe"]
    print(f"\nuser vectors (A): centred cosine with own mean liked-item embedding "
          f"{up['cos_own_mean']:.3f} vs other user's {up['cos_other_mean']:.4f} "
          f"({up['n_users']:,} users with >= 20 liked items); by activity "
          f"{up['cos_own_20-100']:.3f} / {up['cos_own_100-500']:.3f} / {up['cos_own_500-1000000000']:.3f}")

    D = json.load(open(RES / "decomp_blend.json"))
    print("\n## Which normalisation helps (A, events in its window, test, lambda chosen on validation)\n")
    print("| form | lambda | test gain |")
    print("|---|---|---|")
    for f in ["dot", "hist_norm", "cand_norm", "cos"]:
        i = int(np.argmax(D["A"][f"val/{f}"]))
        R = np.load(RES / f"decomp_A_{f}.npy")
        print(f"| {f} | {D_LAM[i]:g} | {ci(ndcg(R[i]) - ndcg(R[0]))} |")

    print("\n## Retrained output heads\n")
    print("| head | Spearman(norm, popularity) | val NDCG@10 | test NDCG@10 | vs A | returning | new | blend gain (val lambda) |")
    print("|---|---|---|---|---|---|---|---|")
    heads = [("A", "U_wall_L10", "h.e_i"), ("A_bias", "H_dot_bias", "+ item bias"),
             ("A_cos", "H_dot_cos", "+ cosine term"), ("A_cos_bias", "H_dot_cos_bias", "+ cosine + bias")]
    gA = ndcg(load("U_wall_L10")[1])
    for key, name, lab in heads:
        if key not in D:
            continue
        g = ndcg(load(name)[1])
        i = int(np.argmax(D[key]["val/cos"]))
        R = np.load(RES / f"decomp_{key}_cos.npy")
        vs = "-" if key == "A" else ci(g - gA)
        r_ = "-" if key == "A" else ci(g - gA, ret)
        n_ = "-" if key == "A" else ci(g - gA, ~ret)
        print(f"| {lab} | {D[key]['norm_pop_spearman']:+.2f} | {D[key]['val/cos'][0]:.4f} | {g.mean():.4f} | "
              f"{vs} | {r_} | {n_} | {ci(ndcg(R[i]) - g)} (lambda={D_LAM[i]:g}) |")


if __name__ == "__main__":
    sys.exit(main())

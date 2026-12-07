"""Tables and figures for the follow-up: long history at inference only, on top of A.

Reads data/results/infer_long.json, infer_*.npy (inference-only variants) and FT_*.npz
(fine-tuned variants); writes outputs/fig7-8 and a markdown table to stdout.
Settings are chosen on validation; CIs are user-cluster bootstrap of paired differences.
"""
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))  # our own code dir
from analyze import (C1, C2, GRAY, INK, INK2, OUT, RES, SURF, cluster_boot, load,  # noqa: E402
                     meta, ndcg, plt)

LAMBDAS = [0.0, 0.25, 0.5, 1.0, 2.0, 4.0, 8.0]
SERVE = [10, 25, 50, 100, 200, 400, 800]
TRAINED_L = {"A": 10, "A_noID": 10, "L50": 50}


def best(res, mode, grid):
    """Validation-selected setting and its test NDCG."""
    vals = {g: res[f"val/{mode}/{g}"] for g in grid if f"val/{mode}/{g}" in res}
    g = max(vals, key=vals.get)
    return g, res[f"test/{mode}/{g}"]


def main():
    J = json.load(open(RES / "infer_long.json"))
    targets, base_r = load("U_wall_L10")
    m = meta(targets)
    users, ret = m["user"], m["n_pre"] > 0
    nb = m["n_before"]
    base = ndcg(base_r)

    # ------------------------------------------------------------ variants vs A
    variants = []  # (label, per-target ndcg, kind)
    g_naive, _ = best(J["A"], "naive", SERVE)
    g_pi, _ = best(J["A"], "pi", SERVE)
    print(f"validation picks: widen L'={g_naive}, position interpolation L'={g_pi} "
          f"(10 = do not widen)")
    for f, lab in [("infer_A_naive_50", "widen attention to 50 events"),
                   ("infer_A_pi_50", "widen to 50 + position interpolation")]:
        variants.append((lab, ndcg(np.load(RES / f"{f}.npy")), "inference only"))
    for mode, lab in [("blend_all", "retrieval blend, all older events"),
                      ("blend_liked", "retrieval blend, older events rated >= 4")]:
        g, _ = best(J["A"], mode, LAMBDAS)
        variants.append((f"{lab} (lambda={g:g})", ndcg(np.load(RES / f"infer_A_{mode}_{g}.npy")),
                         "inference only"))
    for name, lab in [("FT_L10_3M", "fine-tune 3M, L=10 (control)"),
                      ("FT_L50_3M", "fine-tune 3M, L=50"),
                      ("FT_L200_3M", "fine-tune 3M, L=200"),
                      ("FT_L10_10M", "fine-tune 10M, L=10 (control)"),
                      ("FT_L50_10M", "fine-tune 10M, L=50"),
                      ("FT_L200_10M", "fine-tune 10M, L=200"),
                      ("FT_L50_1M", "fine-tune 1M, L=50")]:
        x = load(name)
        if x is not None:
            variants.append((lab, ndcg(x[1]), "fine-tuned"))
    ref = load("G_wall_L50")
    variants.append(("retrain from scratch at L=50 (no ID)", ndcg(ref[1]), "retrained"))

    print(f"A (U_wall_L10) test NDCG@10 = {base.mean():.4f}\n")
    print("| variant | kind | NDCG@10 | diff vs A | 95% CI | returning | new |")
    print("|---|---|---|---|---|---|---|")
    rows = []
    for lab, g, kind in variants:
        d = g - base
        lo, hi = cluster_boot(d, users)
        lor, hir = cluster_boot(d[ret], users[ret], B=400)
        lon, hin = cluster_boot(d[~ret], users[~ret], B=400)
        rows.append((lab, kind, d, (lo, hi), (lor, hir), (lon, hin)))
        print(f"| {lab} | {kind} | {g.mean():.4f} | {d.mean():+.4f} | [{lo:+.4f}, {hi:+.4f}] | "
              f"{d[ret].mean():+.4f} [{lor:+.4f}, {hir:+.4f}] | {d[~ret].mean():+.4f} [{lon:+.4f}, {hin:+.4f}] |")

    # by history length, for the best inference-only and fine-tuned variants
    edges = [1, 20, 50, 200, 1000, 10**9]
    labs = ["1-19", "20-49", "50-199", "200-999", "1000+"]
    print("\ndiff vs A by number of prior events:", labs)
    for lab, g, kind in variants:
        d = g - base
        print(f"  {lab[:56]:56s}", " ".join(f"{d[(nb >= a) & (nb < b)].mean():+.4f}"
                                             for a, b in zip(edges[:-1], edges[1:])))

    print("\ncurves (test NDCG@10):")
    for key in J:
        for mode in ["naive", "pi"]:
            print(f"  {key} {mode}:", {L: round(J[key].get(f"test/{mode}/{L}", np.nan), 4)
                                       for L in SERVE if L >= TRAINED_L[key]})
        for mode in ["blend_all", "blend_liked"]:
            print(f"  {key} {mode}:", {l: round(J[key][f"test/{mode}/{l}"], 4) for l in LAMBDAS})

    # ------------------------------------------- fig7: inference-only curves
    fig, axs = plt.subplots(1, 2, figsize=(10.4, 4.5), gridspec_kw={"width_ratios": [1.15, 1]})
    ax = axs[0]
    for key, col, lab in [("A", C1, "A (trained at L=10)"), ("L50", C2, "trained at L=50")]:
        for mode, ls, mk in [("naive", "-", "o"), ("pi", "--", "s")]:
            Ls = [L for L in SERVE if L >= TRAINED_L[key] and f"test/{mode}/{L}" in J[key]]
            ax.plot(Ls, [J[key][f"test/{mode}/{L}"] for L in Ls], color=col, ls=ls, lw=2,
                    marker=mk, ms=6, markeredgecolor=SURF, markeredgewidth=1.5,
                    label=f"{lab}, {'widen only' if mode == 'naive' else 'widen + position interp.'}")
    ax.set_xscale("log")
    ax.set_xticks(SERVE, [str(L) for L in SERVE])
    ax.set_xlabel("history length given at serving time (events)")
    ax.set_ylabel("test NDCG@10")
    ax.set_title("(a) Let the model attend further back")
    ax.legend(fontsize=8, loc="upper center", bbox_to_anchor=(0.5, -0.17), ncol=2, frameon=False)
    ax = axs[1]
    for mode, col, lab in [("blend_all", C1, "all older events"),
                           ("blend_liked", C2, "older events rated >= 4")]:
        ys = [J["A"][f"test/{mode}/{l}"] for l in LAMBDAS]
        ax.plot(range(len(LAMBDAS)), ys, color=col, lw=2, marker="o", ms=6,
                markeredgecolor=SURF, markeredgewidth=1.5, label=lab)
        g, _ = best(J["A"], mode, LAMBDAS)
        k = LAMBDAS.index(g)
        ax.plot([k], [ys[k]], marker="o", ms=11, mfc="none", mec=INK, mew=1.2)
    ax.axhline(base.mean(), color=GRAY, lw=1.2, ls=":", label="A as trained")
    ax.set_xticks(range(len(LAMBDAS)), [str(l) for l in LAMBDAS])
    ax.set_xlabel("blend weight lambda (ring: chosen on validation)")
    ax.set_title("(b) Keep A, add a retrieval score from older events")
    ax.legend(fontsize=8, loc="upper center", bbox_to_anchor=(0.5, -0.17), ncol=3, frameon=False)
    fig.tight_layout()
    fig.savefig(OUT / "fig7_infer_only.png", dpi=160)
    plt.close(fig)

    # --------------------------------------- fig8: gains over A, by user type
    rows = [r for r in rows if r[0] != "fine-tune 1M, L=50"]
    fig, ax = plt.subplots(figsize=(7.6, 0.46 * len(rows) + 1.3))
    ys = np.arange(len(rows))[::-1]
    for y, (lab, kind, d, ci, cir, cin) in zip(ys, rows):
        for off, msk, c, col, name in [(0.17, ret, cir, C1, "returning users"),
                                       (-0.17, ~ret, cin, C2, "new users")]:
            ax.barh(y + off, d[msk].mean(), height=0.32, color=col,
                    label=name if y == ys[0] else None)
            ax.plot(c, [y + off] * 2, color=INK, lw=0.9)
    ax.axvline(0, color=INK2, lw=0.8)
    ax.set_yticks(ys, [r[0] for r in rows], fontsize=8.5)
    ax.set_xlabel("change in test NDCG@10 vs A (95% CI)")
    ax.grid(axis="y", visible=False)
    ax.legend(loc="lower left", fontsize=8.5)
    ax.set_title("Changes on top of A, by user type")
    fig.tight_layout()
    fig.savefig(OUT / "fig8_on_top_of_A.png", dpi=160)
    plt.close(fig)


if __name__ == "__main__":
    sys.exit(main())

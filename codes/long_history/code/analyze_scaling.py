"""Scaling view of every arm: test NDCG@10 against training FLOPs and against per-example
inference FLOPs, for both architectures; the epoch effect (equal compute vs one epoch);
and the window x history-length grids (fig1). Writes outputs/fig1, fig9, fig10 and a
markdown table to stdout."""
import glob
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))  # our own code dir
from analyze import (C1, C2, GRAY, INK, INK2, OUT, RES, SEQ, SURF, cluster_boot,  # noqa: E402
                     load, meta, ndcg, plt)
from flops import inference_flops, tag, training_flops  # noqa: E402
from train import Events  # noqa: E402

SKIP = ("tune", "dbg", "H_", "D_")


def frontier(x, y):
    """Upper-left Pareto frontier: points no other point beats on both lower x and higher y."""
    o = np.argsort(x)
    fx, fy, best = [], [], -1
    for i in o:
        if y[i] > best:
            fx.append(x[i]); fy.append(y[i]); best = y[i]
    return np.array(fx), np.array(fy)


def main():
    targets, _ = load("U_wall_L10")
    m = meta(targets)
    users = m["user"]
    cfgs = {}
    for f in glob.glob(str(RES / "*.json")):
        j = json.load(open(f))
        if "name" in j:
            cfgs[j["name"]] = j
    ev = Events()
    rows = []
    for name, c in sorted(cfgs.items()):
        if name.startswith(SKIP) or not (RES / f"{name}.npz").exists():
            continue
        x = load(name)
        if not np.array_equal(x[0], targets):
            continue
        g = ndcg(x[1])
        rows.append(dict(name=name, tag=tag(c, cfgs), arch=c.get("arch", "ours"),
                         ep=c.get("best_epoch", c.get("epochs", 1)), multi=c.get("epochs", 1) > 1,
                         ft=bool(c.get("init")), ndcg=g.mean(), g=g,
                         train=training_flops(c, ev, cfgs), infer=inference_flops(c, ev.n_items),
                         window=str(c["window"]), L=c["L"], uid=c["uid"],
                         frac=c.get("label_frac", 1.0), regime=c["regime"], seed=c.get("seed", 0)))
    R = {r["name"]: r for r in rows}

    print("| arm | test NDCG@10 | 95% CI | training FLOPs | inference FLOPs / request |")
    print("|---|---|---|---|---|")
    for r in sorted(rows, key=lambda r: -r["ndcg"]):
        lo, hi = cluster_boot(r["g"], users, B=300)
        print(f"| {r['tag']} | {r['ndcg']:.4f} | [{lo:.4f}, {hi:.4f}] | {r['train']:.2e} | {r['infer']:.2e} |")

    # ------------------------------------------------------------ epoch effect
    print("\n## Equal compute (many epochs) vs one epoch, same labels\n")
    print("| arm (many epochs) | NDCG | same arm, 1 epoch | NDCG | difference | 95% CI |")
    print("|---|---|---|---|---|---|")
    for r in sorted(rows, key=lambda r: (r["arch"], r["window"], r["L"])):
        alt = {"C_w1461_s0": "C_w1461_e1", "C_wall_s0": "C_wall_e1",
               "S_C_w1461": "S_C_w1461_e1"}.get(r["name"], r["name"] + "_e1")
        if not r["multi"] or alt not in R:
            continue
        d = r["g"] - R[alt]["g"]
        lo, hi = cluster_boot(d, users, B=300)
        print(f"| {r['tag']} | {r['ndcg']:.4f} | {R[alt]['tag']} | {R[alt]['ndcg']:.4f} | "
              f"{d.mean():+.4f} | [{lo:+.4f}, {hi:+.4f}] |")

    print("\n## Architecture: SASRec - RoPE-RT, same settings\n")
    for r in sorted(rows, key=lambda r: r["name"]):
        if r["arch"] == "sasrec" and r["name"][2:] in R:
            o = R[r["name"][2:]]
            d = r["g"] - o["g"]
            lo, hi = cluster_boot(d, users, B=300)
            print(f"  {o['tag']:42s} RoPE-RT {o['ndcg']:.4f}  SASRec {r['ndcg']:.4f}  "
                  f"diff {d.mean():+.4f} [{lo:+.4f}, {hi:+.4f}]")

    print("\n## Why SASRec scores higher: RoPE-RT, changed one step at a time\n")
    print("| no ID, 1y, 34 ep, L=10 | test NDCG@10 | 95% CI |")
    print("|---|---|---|")
    for n, lab in [("G_w365_L10", "RoPE-RT"),
                   ("X_abspos_w365_L10", "+ learned absolute positions instead of rotary"),
                   ("X_chunk_w365_L10", "+ SASRec-style training chunks"),
                   ("X_noside_w365_L10", "+ item-only tokens (no rating / time-gap embeddings)"),
                   ("X_scale_w365_L10", "+ item embeddings scaled by sqrt(d)"),
                   ("X_noside_scale_chunk_abspos_w365_L10", "+ all four"),
                   ("S_G_w365_L10", "SASRec")]:
        if n in R:
            lo, hi = cluster_boot(R[n]["g"], users, B=300)
            print(f"| {lab} | {R[n]['ndcg']:.4f} | [{lo:.4f}, {hi:.4f}] |")

    # ------------------------------------------------------------- fig1: grids
    windows = [("91", "3 months"), ("365", "1 year"), ("1461", "4 years"), ("all", "28 years")]
    Ls = [10, 50, 200, 800]
    panels = [("sasrec", False, "SASRec, equal compute"), ("sasrec", True, "SASRec, 1 epoch")]
    grids = []
    for arch, one, _ in panels:
        G = np.full((len(windows), len(Ls)), np.nan)
        pre = "S_" if arch == "sasrec" else ""
        for i, (w, _) in enumerate(windows):
            for j, L in enumerate(Ls):
                n = f"{pre}G_w{w}_L{L}" if w != "all" else f"{pre}G_wall_L{L}"
                if one and w != "all":
                    n += "_e1"
                if n in R:
                    G[i, j] = R[n]["ndcg"]
        grids.append(G)
    vmin = np.nanmin([np.nanmin(g) for g in grids])
    vmax = np.nanmax([np.nanmax(g) for g in grids])
    from matplotlib.colors import LinearSegmentedColormap
    cmap = LinearSegmentedColormap.from_list("seq", SEQ)
    fig, axs = plt.subplots(1, 2, figsize=(11.0, 4.2), gridspec_kw={"wspace": 0.45})
    axs = np.array([axs])
    for ax, G, (arch, one, title) in zip(axs.flat, grids, panels):
        im = ax.imshow(G, cmap=cmap, vmin=vmin, vmax=vmax, aspect="auto")
        ax.grid(False)
        mid = vmin + 0.6 * (vmax - vmin)
        for i in range(G.shape[0]):
            for j in range(G.shape[1]):
                if not np.isnan(G[i, j]):
                    ax.text(j, i, f"{G[i, j]:.4f}", ha="center", va="center", fontsize=8.5,
                            color="white" if G[i, j] > mid else INK)
                elif j == 1:
                    ax.text(1.5, i, "not run", ha="center", va="center", fontsize=8.5, color=INK2)
        ep = {"91": "151", "365": "34", "1461": "6", "all": "1"}
        ylab = [f"{lab}\n({'1' if one or w == 'all' else ep[w]} ep)" for w, lab in windows]
        ax.set_xticks(range(len(Ls)), [str(L) for L in Ls])
        ax.set_yticks(range(len(windows)), ylab, fontsize=8.5)
        ax.set_title(title)
        for s in ax.spines.values():
            s.set_visible(False)
    for ax in axs[0]:
        ax.set_xlabel("history length L (events)")
    for ax in axs[:, 0]:
        ax.set_ylabel("years of training labels")
    fig.colorbar(im, ax=axs, shrink=0.6).outline.set_visible(False)
    fig.suptitle("Test NDCG@10, no user ID", fontweight="bold")
    fig.savefig(OUT / "fig1_grid.png", dpi=160, bbox_inches="tight")
    plt.close(fig)

    # ------------------------------------------------- fig9/10: scaling scatter
    for key, fname, xlab in [("train", "fig9_train_flops.png", "training FLOPs (log scale)"),
                             ("infer", "fig10_infer_flops.png",
                              "forward FLOPs per request (log scale)")]:
        fig, ax = plt.subplots(figsize=(8.6, 5.4))
        sub = [r for r in rows if r["arch"] == "sasrec"]
        x = np.array([r[key] for r in sub]); y = np.array([r["ndcg"] for r in sub])
        for r in sub:
            mk = "^" if r["ft"] else ("s" if r["multi"] else "o")
            ax.scatter(r[key], r["ndcg"], marker=mk, s=46, color=C1, edgecolor=SURF,
                       linewidth=1.2, zorder=3)
        fx, fy = frontier(x, y)
        ax.step(fx, fy, where="post", color=C1, lw=1.2, ls="--", alpha=0.8,
                label="best score at this cost or less")
        if key == "train":
            callouts = {"S_G_w365_L10": (-10, 4, "right"), "S_U_wall_L10": (40, -40, "left"),
                        "S_G_w365_L800": (10, -3, "left"), "S_G_w91_L10": (-10, 4, "right"),
                        "S_G_w365_L10_e1": (10, 6, "left"), "S_G_wall_L800": (10, -3, "left")}
        else:  # best arm at each history length, plus the user-ID arm
            callouts = {"S_U_wall_L10": (10, -12, "left")}
            for v in sorted(set(x)):
                b = max((r for r in sub if r[key] == v and not r["ft"]), key=lambda r: r["ndcg"])
                callouts[b["name"]] = (10, 2, "left")
        for r in sub:
            if r["name"] in callouts:
                dx, dy, ha = callouts[r["name"]]
                ax.annotate(r["tag"].replace("SASRec: ", ""), (r[key], r["ndcg"]),
                            xytext=(dx, dy), textcoords="offset points", fontsize=7.5,
                            color=INK2, ha=ha,
                            arrowprops=dict(arrowstyle="-", color=GRAY, lw=0.6))
        for mk, lab in [("o", "1 epoch"), ("s", "many epochs"), ("^", "fine-tuned")]:
            ax.scatter([], [], marker=mk, color=GRAY, s=40, label=lab)
        ax.set_xscale("log")
        ax.set_xlabel(xlab)
        ax.set_ylabel("test NDCG@10")
        ax.legend(fontsize=8, loc="lower right")
        ax.set_title("SASRec: score vs " + ("training compute" if key == "train" else "serving compute"))
        fig.tight_layout()
        fig.savefig(OUT / fname, dpi=160)
        plt.close(fig)


if __name__ == "__main__":
    sys.exit(main())

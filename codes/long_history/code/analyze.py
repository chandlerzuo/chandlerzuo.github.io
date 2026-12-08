"""Tables and figures for the long-history post.

Reads data/results/*.npz (per-target ranks, same targets for every arm), joins per-target
metadata (new vs returning user, days away, history length), and writes outputs/fig*.png
plus a markdown table to stdout. Confidence intervals use a user-cluster bootstrap.
"""
import json
import sys
from pathlib import Path

import matplotlib
import numpy as np

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
RES = ROOT / "data" / "results"
OUT = ROOT / "outputs"

# reference palette (dataviz skill): categorical slots 1-3, sequential blue, text tokens
C1, C2, C3 = "#2a78d6", "#eb6834", "#1baf7a"
GRAY = "#b4b2ab"
SURF, INK, INK2 = "#fcfcfb", "#0b0b0b", "#52514e"
SEQ = ["#cde2fb", "#9ec5f4", "#6da7ec", "#3987e5", "#256abf", "#184f95", "#0d366b"]

plt.rcParams.update({
    "figure.facecolor": SURF, "axes.facecolor": SURF, "savefig.facecolor": SURF,
    "axes.edgecolor": GRAY, "axes.labelcolor": INK2, "xtick.color": INK2, "ytick.color": INK2,
    "text.color": INK, "axes.spines.top": False, "axes.spines.right": False,
    "axes.grid": True, "grid.color": "#e6e5e1", "grid.linewidth": 0.6, "axes.axisbelow": True,
    "font.size": 10, "axes.titlesize": 11, "axes.titleweight": "bold", "legend.frameon": False,
})

WINDOWS = [("91", "3 months\n(151 ep)"), ("365", "1 year\n(34 ep)"), ("1461", "4 years\n(6 ep)"),
           ("all", "28 years\n(1 ep, time order)")]
LENGTHS = [10, 50, 200, 800]
# arms are named by: user ID or not, years of training labels, epochs, history length L
# ('28y, 1 ep' = one pass over all 28 years in time order, i.e. recurring training)
# All figures use the SASRec arms (S_*); RoPE-RT (internal arch 'ours') had an input-scaling
# flaw (see analyze_scaling.py's ablation table and norms_check.py).
KEY = [("S_U_wall_L10", "ID, 28y, 1 ep, L=10", C1),
       ("S_G_w365_L800", "no ID, 1y, 34 ep, L=800", C2),
       ("S_G_w365_L10", "no ID, 1y, 34 ep, L=10", C3)]


def ndcg(r):
    return np.where(r < 10, 1 / np.log2(r + 2), 0.0)


def load(name):
    p = RES / f"{name}.npz"
    if not p.exists():
        return None
    d = np.load(p)
    return d["targets"], d["ranks"]


def meta(targets):
    d = np.load(ROOT / "data" / "events.npz")
    ptr, ts, item = d["user_ptr"], d["ts"], d["item"]
    t_val, t_test = int(d["t_val"]), int(d["t_test"])
    uidx = np.searchsorted(ptr, targets, side="right") - 1
    start = ptr[uidx]
    n_pre =np.array([np.searchsorted(ts[s:e], t_test) for s, e in zip(start, ptr[uidx + 1])])
    last_pre = np.where(n_pre > 0, ts[np.maximum(start + n_pre - 1, 0)], -1)
    away = np.where(n_pre > 0, (t_test - last_pre) / 86400, np.nan)
    return dict(user=uidx, n_pre=n_pre, away=away, n_before=targets - start,
                ptr=ptr, ts=ts, item=item, t_val=t_val, t_test=t_test)


def popularity_ranks(targets, m):
    """Rank by number of ratings in the 30 days before the test cutoff, excluding seen items."""
    ts, item, ptr = m["ts"], m["item"], m["ptr"]
    recent = (ts >= m["t_test"] - 30 * 86400) & (ts < m["t_test"]) & (item >= 2)
    pop = np.bincount(item[recent], minlength=item.max() + 1).astype(float)
    pop[:2] = -1
    pop += np.arange(len(pop)) * 1e-9  # deterministic tie-break
    srt = np.sort(pop)
    ranks = np.empty(len(targets), np.int64)
    for k, t in enumerate(targets):
        c = pop[item[t]]
        seen = item[ptr[m["user"][k]]:t]
        ranks[k] = (len(srt) - np.searchsorted(srt, c, side="right")) - int((pop[seen] > c).sum())
    return ranks


def cluster_boot(x, users, B=1000, seed=0):
    """95% CI of the mean of x, resampling users (x may be a paired difference)."""
    uu, inv = np.unique(users, return_inverse=True)
    s = np.bincount(inv, weights=x)
    n = np.bincount(inv).astype(float)
    rng = np.random.default_rng(seed)
    w = rng.multinomial(len(uu), np.full(len(uu), 1 / len(uu)), size=B)
    means = (w @ s) / (w @ n)
    return np.percentile(means, [2.5, 97.5])


def main():
    OUT.mkdir(exist_ok=True)
    base = load("U_wall_L10")
    targets = base[0]
    m = meta(targets)
    users = m["user"]
    res = {}
    for p in sorted(RES.glob("*.npz")):
        t, r = np.load(p)["targets"], np.load(p)["ranks"]
        if len(t) == len(targets) and np.array_equal(t, targets):
            res[p.stem] = r
    res["popularity"] = popularity_ranks(targets, m)
    info = {p.stem: json.load(open(p)) for p in RES.glob("*.json")}

    ret = m["n_pre"] > 0
    print(f"test targets {len(targets):,}; users {len(np.unique(users)):,}; "
          f"returning-user targets {ret.mean():.1%}")

    # ---------------------------------------------------------------- table
    print("\n| arm | labels | L | user ID | NDCG@10 all | 95% CI | returning | new | HR@10 | train min |")
    print("|---|---|---|---|---|---|---|---|---|---|")
    for name, r in sorted(res.items(), key=lambda kv: -ndcg(kv[1]).mean()):
        g = ndcg(r)
        lo, hi = cluster_boot(g, users)
        j = info.get(name, {})
        print(f"| {name} | {j.get('window', '-')} | {j.get('L', '-')} | {'yes' if j.get('uid') else 'no'} "
              f"| {g.mean():.4f} | [{lo:.4f}, {hi:.4f}] | {g[ret].mean():.4f} | {g[~ret].mean():.4f} "
              f"| {(r < 10).mean():.4f} | {j.get('train_seconds', 0) / 60:.0f} |")

    print("\npaired differences in NDCG@10 (user-cluster bootstrap):")
    pairs = [("S_G_w365_L800", "S_U_wall_L10"),   # the two approaches in the question
             ("S_G_w365_L10", "S_U_wall_L10"),    # best arm vs memory in the weights
             ("S_G_w365_L10", "S_G_w365_L800"),   # history length, 1y window
             ("S_G_wall_L800", "S_G_wall_L10"),   # history length, 28y
             ("S_G_w365_L800", "S_G_wall_L800"),  # label window at L=800
             ("S_G_w365_L10", "S_G_wall_L10"),    # label window at L=10
             ("S_U_wall_L10", "S_G_wall_L10"),    # user ID, 28y, L=10
             ("S_U_w365_L10", "S_G_w365_L10"),    # user ID, 1y, L=10
             ("S_U_wall_L800", "S_G_wall_L800"),  # user ID, 28y, L=800
             ("S_U_wall_L10_shuf", "S_U_wall_L10"),  # time order vs shuffled, 1 epoch
             ("S_G_w365_L10", "S_G_w365_L10_e1"),  # 34 epochs vs 1, 1y
             ("S_C_w1461", "S_G_w365_L50"),       # same labels: 4y subsample vs 1y
             ("S_C_wall_s0", "S_G_w365_L50"),     # same labels: 28y subsample vs 1y
             ("S_B_s1", "S_G_w365_L800")]         # seed noise
    for a, b in pairs:
        if a in res and b in res:
            for lab, msk in [("all", np.ones_like(ret)), ("returning", ret), ("new", ~ret)]:
                d = ndcg(res[a])[msk] - ndcg(res[b])[msk]
                lo, hi = cluster_boot(d, users[msk])
                print(f"  {a} - {b} [{lab}]: {d.mean():+.4f} [{lo:+.4f}, {hi:+.4f}]")

    # fig1 (window x history-length grids, both architectures) is drawn by analyze_scaling.py

    # ---------------------------------------------------------- fig2: main arms
    arms = [("popularity", "popularity, last 30 days"),
            ("S_U_wall_L10", "ID, 28y, 1 ep, L=10"),
            ("S_G_wall_L10", "no ID, 28y, 1 ep, L=10"),
            ("S_U_wall_L10_shuf", "ID, 28y, 1 ep (shuffled order), L=10"),
            ("S_U_wall_L800", "ID, 28y, 1 ep, L=800"),
            ("S_G_w365_L800", "no ID, 1y, 34 ep, L=800"),
            ("S_B_s1", "no ID, 1y, 34 ep, L=800 (second seed)"),
            ("S_G_w365_L800_e1", "no ID, 1y, 1 ep, L=800"),
            ("S_G_w365_L10", "no ID, 1y, 34 ep, L=10"),
            ("S_G_w365_L10_e1", "no ID, 1y, 1 ep, L=10"),
            ("S_U_w365_L10", "ID, 1y, 34 ep, L=10"),
            ("S_G_w1461_L10", "no ID, 4y, 6 ep, L=10")]
    arms = [a for a in arms if a[0] in res]
    fig, ax = plt.subplots(figsize=(7.6, 0.42 * len(arms) + 1.0))
    ys = np.arange(len(arms))[::-1]
    for y, (name, lab) in zip(ys, arms):
        g = ndcg(res[name])
        lo, hi = cluster_boot(g, users)
        col = {"S_U_wall_L10": C1, "S_G_w365_L800": C2, "S_G_w365_L10": C3}.get(name, GRAY)
        ax.barh(y, g.mean(), height=0.62, color=col)
        ax.plot([lo, hi], [y, y], color=INK, lw=1)
        ax.text(hi + 0.0008, y, f"{g.mean():.4f}", va="center", fontsize=9, color=INK2)
    ax.set_yticks(ys, [a[1] for a in arms])
    ax.set_xlabel("test NDCG@10 (lines: 95% user-bootstrap CI)")
    ax.grid(axis="y", visible=False)
    ax.set_title("SASRec, 2023 test set\n(user ID, years of labels, epochs, history length L)")
    fig.tight_layout()
    fig.savefig(OUT / "fig2_arms.png", dpi=160)
    plt.close(fig)

    # --------------------------------------------- fig3: by time away / new users
    key = [k for k in KEY if k[0] in res]
    bins = [("new user", ~ret),
            ("< 1 week", ret & (m["away"] < 7)),
            ("1 wk - 3 mo", ret & (m["away"] >= 7) & (m["away"] < 91)),
            ("3 mo - 1 yr", ret & (m["away"] >= 91) & (m["away"] < 365)),
            ("> 1 yr", ret & (m["away"] >= 365))]
    fig, ax = plt.subplots(figsize=(7.6, 4.0))
    wbar = 0.8 / len(key)
    for k, (name, lab, col) in enumerate(key):
        g = ndcg(res[name])
        vals = [g[msk].mean() for _, msk in bins]
        cis = [cluster_boot(g[msk], users[msk], B=400) for _, msk in bins]
        x = np.arange(len(bins)) + (k - (len(key) - 1) / 2) * wbar
        ax.bar(x, vals, width=wbar - 0.03, color=col, label=lab)
        for xi, (lo, hi) in zip(x, cis):
            ax.plot([xi, xi], [lo, hi], color=INK, lw=0.9)
    counts = [f"{lab}\n{len(np.unique(users[msk])):,} users" for lab, msk in bins]
    ax.set_xticks(range(len(bins)), counts)
    ax.set_xlabel("time between the user's last pre-2023 rating and 1 Jan 2023")
    ax.set_ylabel("test NDCG@10")
    ax.grid(axis="x", visible=False)
    ax.legend(loc="upper right", fontsize=8.5)
    ax.set_title("SASRec, by how long the user had been away before 2023")
    fig.tight_layout()
    fig.savefig(OUT / "fig3_away.png", dpi=160)
    plt.close(fig)

    # ------------------------------------------- fig4: by length of user history
    edges = [1, 20, 50, 200, 1000, 10**9]
    labs = ["1-19", "20-49", "50-199", "200-999", "1000+"]
    nb = m["n_before"]
    fig, ax = plt.subplots(figsize=(7.0, 3.8))
    for name, lab, col in key:
        g = ndcg(res[name])
        vals = [g[(nb >= a) & (nb < b)].mean() for a, b in zip(edges[:-1], edges[1:])]
        ax.plot(range(len(labs)), vals, color=col, lw=2, marker="o", ms=6, label=lab,
                markeredgecolor=SURF, markeredgewidth=1.5)
    ax.set_xticks(range(len(labs)), labs)
    ax.set_xlabel("number of events the user has before the test event")
    ax.set_ylabel("test NDCG@10")
    ax.legend(fontsize=8.5)
    ax.set_title("SASRec, by length of the user's history")
    fig.tight_layout()
    fig.savefig(OUT / "fig4_length.png", dpi=160)
    plt.close(fig)

    fig_control(res, users)

    # --------------------------------- fig5: test-time truncation (eval_trunc.py)
    tr = RES / "truncation.json"
    if tr.exists():
        T = json.load(open(tr))
        fig, ax = plt.subplots(figsize=(6.4, 3.8))
        for (name, lab, col) in [("S_G_w365_L800", "no ID, 1y, 34 ep, L=800", C2),
                                 ("S_G_wall_L800", "no ID, 28y, 1 ep, L=800", C3),
                                 ("S_U_wall_L800", "ID, 28y, 1 ep, L=800", GRAY)]:
            if name in T:
                Ls = sorted(int(k) for k in T[name])
                ax.plot(Ls, [T[name][str(L)] for L in Ls], color=col, lw=2, marker="o", ms=6,
                        label=lab, markeredgecolor=SURF, markeredgewidth=1.5)
        if "S_U_wall_L10" in res:
            ax.axhline(ndcg(res["S_U_wall_L10"]).mean(), color=C1, lw=1.2, ls="--",
                       label="ID, 28y, 1 ep, L=10 (served at L=10)")
        ax.set_xscale("log")
        ax.set_xticks([10, 25, 50, 100, 200, 400, 800], ["10", "25", "50", "100", "200", "400", "800"])
        ax.set_xlabel("history given at test time (events), same trained model")
        ax.set_ylabel("test NDCG@10")
        ax.legend(fontsize=8.5)
        ax.set_title("SASRec, truncating the history at serving time")
        fig.tight_layout()
        fig.savefig(OUT / "fig5_truncation.png", dpi=160)
        plt.close(fig)


def label_users(ev_cache={}):
    """Distinct users and labels in each control label set (same rule as train.label_runs)."""
    sys.path.insert(0, str(Path(__file__).resolve().parent))  # our own code dir
    from train import Events, label_runs
    ev = ev_cache.setdefault("ev", Events())
    out = {}
    for key, days, frac in [("1y", 365, 1.0), ("4y", 1461, 0.17357), ("28y", None, 0.029528),
                            ("4y_full", 1461, 1.0), ("28y_full", None, 1.0)]:
        lo = 0 if days is None else ev.t_val - days * 86400
        a, b, _ = label_runs(ev, lo, ev.t_val, frac, 0)
        n = int((b - a + 1).sum())
        u = len(np.unique(ev.uidx[a]))
        out[key] = (n, u)
    return out


def fig_control(res, users):
    """Same number of labels (~915k) drawn from 1, 4 or 28 years; plus full-count references."""
    groups = [("1y", "last 1 year", ["S_G_w365_L50", "S_C_w365_s1"], None),
              ("4y", "last 4 years", ["S_C_w1461", "S_C_w1461_s1"], "S_G_w1461_L50"),
              ("28y", "all 28 years", ["S_C_wall_s0", "S_C_wall_s1"], "S_G_wall_L50")]
    if not all(n in res for _, _, ns, _ in groups for n in ns):
        return
    lu = label_users()
    print("\ncontrol label sets (labels, distinct users):", lu)
    fig, ax = plt.subplots(figsize=(7.4, 4.0))
    for k, (key, lab, names, full) in enumerate(groups):
        bars = [(n, C1) for n in names] + ([(full, GRAY)] if full else [])
        for s_, (n, col) in enumerate(bars):
            g = ndcg(res[n])
            lo, hi = cluster_boot(g, users, B=400)
            x = k + (s_ - (len(bars) - 1) / 2) * 0.27
            leg = None
            if k == 0 and s_ == 0:
                leg = "~915k labels (two seeds)"
            if k == 1 and s_ == 2:
                leg = "every label in the window (4y: 6 ep; 28y: 1 ep)"
            ax.bar(x, g.mean(), width=0.25, color=col, label=leg)
            ax.plot([x, x], [lo, hi], color=INK, lw=0.9)
            print(f"  {n}: {g.mean():.4f} [{lo:.4f}, {hi:.4f}]")
            if col == GRAY:
                n_full, u_full = lu[key + "_full"]
                ax.text(x, hi + 0.002, f"{n_full / 1e6:.1f}M\nlabels", ha="center", va="bottom",
                        fontsize=8, color=INK2)
    ax.set_xticks(range(3), [f"{lab}\n{lu[key][1] / 1e3:.1f}k users" for key, lab, _, _ in groups])
    ax.set_xlabel("where the ~915k training labels come from (no ID, 34 ep, L=50)")
    ax.set_ylabel("test NDCG@10")
    ax.set_ylim(0, 0.125)
    ax.grid(axis="x", visible=False)
    ax.legend(loc="upper right", fontsize=8.5, ncol=2)
    ax.set_title("SASRec: same number of labels, different number of users")
    fig.tight_layout()
    fig.savefig(OUT / "fig6_control.png", dpi=160)
    plt.close(fig)


if __name__ == "__main__":
    sys.exit(main())

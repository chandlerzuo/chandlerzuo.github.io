"""Summarize the Titans-style experiment, including paired user bootstraps."""
import argparse
import json
from pathlib import Path

import numpy as np

from train import Events, RES


def gain(ranks):
    return np.where(ranks < 10, 1 / np.log2(ranks + 2), 0.0)


def interval(x, users, samples=2000, seed=0):
    _, inverse = np.unique(users, return_inverse=True)
    sums = np.bincount(inverse, weights=x)
    counts = np.bincount(inverse)
    rng = np.random.default_rng(seed)
    means = []
    for _ in range(0, samples, 100):
        selection = rng.integers(len(sums), size=(min(100, samples - len(means)), len(sums)))
        means.extend(sums[selection].sum(axis=1) / counts[selection].sum(axis=1))
    return np.quantile(means, [0.025, 0.975])


def comparison(x, y, users):
    diff = x - y
    lo, hi = interval(diff, users)
    return f"{diff.mean():+.5f} [{lo:+.5f}, {hi:+.5f}]"


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--prefix", default="tt_full")
    args = p.parse_args()
    ev = Events()
    base = np.load(RES / "S_G_w365_L10.npz")
    targets, ref = base["targets"], gain(base["ranks"])
    users = ev.uidx[targets]
    outputs = {}
    control_config = json.loads((RES / f"{args.prefix}_none_s0.json").read_text())
    memory_config = json.loads((RES / f"{args.prefix}_titans_s0.json").read_text())
    labels = control_config["config"]["labels"] or control_config["n_train_candidates"]
    print("# Titans-style memory experiment\n")
    print(f"All arms fine-tune the same pretrained `S_G_w365_L10` checkpoint on {labels:,} "
          "eligible labels per epoch, from the last training year. "
          f"No-memory and weighted-mean controls run {control_config['config']['epochs']} epochs; "
          f"neural memory runs {memory_config['config']['epochs']}. Validation selects the "
          f"checkpoint. The test has {len(targets):,} events from {len(np.unique(users)):,} users. "
          "The 95% paired bootstrap intervals resample users, conditional on the trained models; "
          "both fine-tuning seeds share the pretrained checkpoint.\n")
    print("## Results\n")
    print("| arm | seed | best epoch | validation NDCG@10 | test NDCG@10 | vs original baseline | train seconds | test seconds |")
    print("|---|---:|---:|---:|---:|---:|---:|---:|")
    print(f"| Original SASRec | — | 25 | 0.08185 | {ref.mean():.5f} | — | — | — |")
    reports = {}
    for seed in (0, 1):
        for mode in ("none", "mean", "titans"):
            name = f"{args.prefix}_{mode}_s{seed}"
            data = np.load(RES / f"{name}.npz")
            assert np.array_equal(data["targets"], targets), name
            report = json.loads((RES / f"{name}.json").read_text())
            reports[seed, mode] = report
            g, empty = gain(data["ranks"]), gain(data["ranks_empty"])
            outputs[seed, mode] = (g, empty)
            epoch = report["best_epoch"]
            val = report["validation"][epoch - 1]["ndcg10"]
            print(f"| {mode} | {seed} | {epoch} | {val:.5f} | {g.mean():.5f} | "
                  f"{comparison(g, ref, users)} | {report.get('training_seconds', float('nan')):.1f} | "
                  f"{report.get('test_seconds', float('nan')):.1f} |")
    print("\n## Matched differences\n")
    print("| comparison | seed | difference [95% user-bootstrap CI] |")
    print("|---|---:|---:|")
    for seed in (0, 1):
        for mode in ("mean", "titans"):
            g, empty = outputs[seed, mode]
            print(f"| {mode} minus no-memory control | {seed} | {comparison(g, outputs[seed, 'none'][0], users)} |")
            print(f"| {mode} with vs without older history | {seed} | {comparison(g, empty, users)} |")
    audit_path = RES / f"{args.prefix}_validation_ablation.json"
    if audit_path.exists():
        audit = json.loads(audit_path.read_text())
        print("\n## Post-hoc validation ablation\n")
        print("| arm | seed | with older history | without older history | difference [95% CI] |")
        print("|---|---:|---:|---:|---:|")
        for seed in (0, 1):
            for mode in ("mean", "titans"):
                row = audit[f"{args.prefix}_{mode}_s{seed}"]
                lo, hi = row["ci95"]
                print(f"| {mode} | {seed} | {row['with_history']['ndcg10']:.5f} | "
                      f"{row['without_history']['ndcg10']:.5f} | "
                      f"{row['difference']:+.5f} [{lo:+.5f}, {hi:+.5f}] |")
    print("\n## By history length\n")
    print("| preceding older events | seed | targets | titans | no memory | difference [95% CI] |")
    print("|---|---:|---:|---:|---:|---:|")
    older = np.maximum(targets - ev.ustart[targets] - 10, 0)
    for label, mask in (("0", older == 0), ("1–49", (older >= 1) & (older < 50)),
                        ("50–199", (older >= 50) & (older < 200)), ("200+", older >= 200)):
        for seed in (0, 1):
            g, control = outputs[seed, "titans"][0], outputs[seed, "none"][0]
            print(f"| {label} | {seed} | {mask.sum()} | {g[mask].mean():.5f} | "
                  f"{control[mask].mean():.5f} | {comparison(g[mask], control[mask], users[mask])} |")
    profile_path = RES / "tt_profile.json"
    if profile_path.exists():
        profile = json.loads(profile_path.read_text())
        print("\n## Approximate counted operations\n")
        print("PyTorch FLOP counter, one 32-example batch padded to 200 older events; "
              "excludes uncounted elementwise and optimizer operations. Total is the full "
              "run's added fine-tuning budget, not just the kept checkpoint.\n")
        print("| arm | train FLOPs/label | test FLOPs/request | total added training FLOPs |")
        print("|---|---:|---:|---:|")
        for mode in ("none", "mean", "titans"):
            entry, report = profile[mode], reports[0, mode]
            cfg = report["config"]
            count = min(cfg["labels"] or report["n_train_candidates"], report["n_train_candidates"])
            total = entry["counted_train_flops_per_label"] * count * cfg["epochs"]
            print(f"| {mode} | {entry['counted_train_flops_per_label']:.3g} | "
                  f"{entry['counted_test_flops_per_request']:.3g} | {total:.3g} |")

    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    fig, ax = plt.subplots(figsize=(7.5, 3.2))
    labels = []
    for i, (mode, seed) in enumerate((("mean", 0), ("mean", 1), ("titans", 0), ("titans", 1))):
        d = outputs[seed, mode][0] - outputs[seed, "none"][0]
        point = d.mean()
        lo, hi = interval(d, users)
        ax.errorbar(point, 3 - i, xerr=[[point - lo], [hi - point]], fmt="o",
                    color="#236c87" if mode == "mean" else "#b85b3f", capsize=4)
        labels.append(f"{'Weighted mean' if mode == 'mean' else 'Neural memory'}, seed {seed}")
    ax.axvline(0, color="#666666", linewidth=1, linestyle="--")
    ax.set_yticks(range(4), labels[::-1])
    ax.set_xlabel("NDCG@10 difference from no-memory control (95% user-bootstrap CI)")
    ax.spines[["top", "right"]].set_visible(False)
    fig.tight_layout()
    out = Path(__file__).resolve().parent.parent / "outputs" / f"fig_titans_{args.prefix}.png"
    fig.savefig(out, dpi=160)
    plt.close(fig)


if __name__ == "__main__":
    main()

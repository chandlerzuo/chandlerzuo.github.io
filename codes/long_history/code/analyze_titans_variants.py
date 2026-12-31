"""Report paired user-bootstrap results for the MAC/MAG/MAL pilot."""
import argparse
import json
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.ticker import FormatStrFormatter, MaxNLocator
import numpy as np

from analyze_titans import comparison, gain, interval
from train import Events, RES


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--prefix", default="ttv2_pilot")
    args = parser.parse_args()
    ev = Events()
    original = np.load(RES / "S_G_w365_L10.npz")
    targets = original["targets"]
    users = ev.uidx[targets]
    modes = ("none", "mean", "titans", "mac", "mag", "mal")
    names = {"none": "No memory", "mean": "Weighted mean", "titans": "Earlier gated residual",
             "mac": "MAC", "mag": "MAG", "mal": "MAL"}
    data, reports = {}, {}
    for seed in (0, 1):
        for mode in modes:
            name = f"{args.prefix}_{mode}_s{seed}"
            report = json.loads((RES / f"{name}.json").read_text())
            saved = np.load(RES / f"{name}.npz")
            assert np.array_equal(saved["targets"], targets), name
            data[seed, mode] = (gain(saved["ranks"]), gain(saved["ranks_empty"]))
            reports[seed, mode] = report
    print("# MAC, MAG and MAL: matched-label pilot\n")
    print("All arms start from the same pretrained SASRec checkpoint and fine-tune on "
          "two epochs of 65,536 sampled recent-year labels. Each seed uses the same "
          "label order across arms. These schedules match label passes, not FLOPs. "
          f"Validation selects a checkpoint; the test has {len(targets):,} events from "
          f"{len(np.unique(users)):,} users. Paired bootstrap intervals resample users, "
          "conditional on the trained models; the two fine-tuning seeds share the "
          "pretrained checkpoint.\n")
    print("| arm | seed | best epoch | validation NDCG@10 | test NDCG@10 | vs matched no-memory control |")
    print("|---|---:|---:|---:|---:|---:|")
    for seed in (0, 1):
        for mode in modes:
            report = reports[seed, mode]
            epoch = report["best_epoch"]
            test = data[seed, mode][0]
            val = report["validation"][epoch - 1]["ndcg10"]
            diff = "—" if mode == "none" else comparison(test, data[seed, "none"][0], users)
            print(f"| {names[mode]} | {seed} | {epoch} | {val:.5f} | {test.mean():.5f} | {diff} |")
    print("\n## Removing older events from the trained model\n")
    print("For MAC, MAG and MAL this removes only the older-event prefix; persistent "
          "tokens and memory processing of recent events remain. No model is retrained.\n")
    print("| arm | seed | with older events | without older events | difference [95% CI] |")
    print("|---|---:|---:|---:|---:|")
    for seed in (0, 1):
        for mode in modes[1:]:
            full, removed = data[seed, mode]
            print(f"| {names[mode]} | {seed} | {full.mean():.5f} | {removed.mean():.5f} | "
                  f"{comparison(full, removed, users)} |")
    profile = json.loads((RES / "tt_profile.json").read_text())
    profile.update(json.loads((RES / "ttv_profile.json").read_text()))
    print("\n## Approximate counted operations\n")
    print("PyTorch's FLOP counter on one 32-example batch padded to 200 older events. "
          "It omits some elementwise and optimizer operations; the total is the full "
          "pilot fine-tuning budget, not only the selected checkpoint.\n")
    print("| arm | train FLOPs/label | test FLOPs/request | full pilot training FLOPs |")
    print("|---|---:|---:|---:|")
    for mode in modes:
        p = profile[mode]
        train, test = p["counted_train_flops_per_label"], p["counted_test_flops_per_request"]
        print(f"| {names[mode]} | {train:.3g} | {test:.3g} | {train * 2 * 65536:.3g} |")
    print("\n## Batched elapsed time\n")
    print("These are wall times on one local GPU run, not single-request latency benchmarks.\n")
    print("| arm | seed | training seconds | full-test seconds |")
    print("|---|---:|---:|---:|")
    for seed in (0, 1):
        for mode in modes:
            r = reports[seed, mode]
            print(f"| {names[mode]} | {seed} | {r['training_seconds']:.1f} | {r['test_seconds']:.1f} |")
    fig, ax = plt.subplots(figsize=(8, 5.5))
    labels = []
    color = {"mean": "#236c87", "titans": "#777777", "mac": "#a5533d",
             "mag": "#986c32", "mal": "#567a4c"}
    rows = [(mode, seed) for mode in modes[1:] for seed in (0, 1)]
    for i, (mode, seed) in enumerate(rows):
        diff = data[seed, mode][0] - data[seed, "none"][0]
        point = diff.mean()
        lo, hi = interval(diff, users)
        ax.errorbar(point, len(rows) - i - 1, xerr=[[point - lo], [hi - point]],
                    fmt="o", color=color[mode], capsize=3)
        labels.append(f"{names[mode]}, seed {seed}")
    ax.axvline(0, color="#666666", linewidth=1, linestyle="--")
    ax.set_yticks(range(len(rows)), labels[::-1])
    ax.set_xlabel("NDCG@10 difference from matched no-memory control (95% user-bootstrap CI)")
    ax.xaxis.set_major_locator(MaxNLocator(nbins=5))
    ax.xaxis.set_major_formatter(FormatStrFormatter("%+.4f"))
    ax.spines[["top", "right"]].set_visible(False)
    fig.tight_layout()
    out = Path(__file__).resolve().parent.parent / "outputs" / "fig_titans_variants.png"
    fig.savefig(out, dpi=160)
    plt.close(fig)


if __name__ == "__main__":
    main()

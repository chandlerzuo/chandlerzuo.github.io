"""Check the input-scale explanation for why SASRec beats RoPE-RT (rotary transformer with
rating and time-gap tokens, internal arch 'ours'): compare the
size of the item part of each input token with the rating, time-gap and position parts, at
initialisation and after training. Norms are weighted by how often each item, rating and
time gap occurs before the cutoff, i.e. the size of a typical input token's parts.
Prints a markdown table; writes data/results/norms_check.json."""
import json
import sys
from pathlib import Path

import numpy as np
import torch

sys.path.insert(0, str(Path(__file__).resolve().parent))  # our own code dir (not data)
from train import RES, Events  # noqa: E402

ARMS = [("G_w365_L10", "RoPE-RT"),
        ("X_sideinit_w365_L10", "+ rating / time-gap tables start at std 0.05"),
        ("X_untie_w365_L10", "+ untied input / output item tables"),
        ("X_scale_w365_L10", "+ item embeddings scaled by sqrt(d)"),
        ("S_G_w365_L10", "SASRec")]
D = 64


def main():
    ev = Events()
    pre = (ev.ts < ev.t_val) & (ev.item >= 2)
    fi = np.bincount(ev.item[pre], minlength=ev.n_items).astype(float)
    fr = np.bincount(ev.rating[pre], minlength=11).astype(float)
    fg = np.bincount(ev.gap[pre], minlength=18).astype(float)
    wavg = lambda W, f: float((np.linalg.norm(W, axis=1) * f).sum() / f.sum())
    out = {}
    print("| arm | test NDCG@10 | item part | rating part | time-gap part | position part | "
          "item share of token norm |")
    print("|---|---|---|---|---|---|---|")
    print(f"| RoPE-RT, at initialisation | – | {0.05 * D ** 0.5:.2f} | {D ** 0.5:.2f} | "
          f"{D ** 0.5:.2f} | – | {0.4 / np.sqrt(0.4 ** 2 + 2 * 64):.2f} |")
    for name, lab in ARMS:
        p = RES / f"{name}.pt"
        if not p.exists():
            continue
        j = json.load(open(RES / f"{name}.json"))
        st = torch.load(p, map_location="cpu", weights_only=False)["state"]
        abl, arch = j.get("ablate", ""), j.get("arch", "ours")
        sc = D ** 0.5 if (arch == "sasrec" or "scale" in abl) else 1.0
        item = sc * wavg(st["item.weight"].numpy(), fi)
        if arch == "sasrec" or "noside" in abl:
            rat = gap = 0.0
        else:
            rat, gap = wavg(st["rating.weight"].numpy(), fr), wavg(st["gap.weight"].numpy(), fg)
        pos = float(st["pos.weight"].norm(dim=1).mean()) if "pos.weight" in st else 0.0
        share = item / np.sqrt(item ** 2 + rat ** 2 + gap ** 2 + pos ** 2)
        out[name] = dict(item=item, rating=rat, gap=gap, pos=pos, share=share,
                         ndcg=j["test"]["ndcg10"])
        if "out.weight" in st:
            out[name]["output_table"] = wavg(st["out.weight"].numpy(), fi)
        print(f"| {lab} | {j['test']['ndcg10']:.4f} | {item:.2f} | {rat:.2f} | {gap:.2f} | "
              f"{pos:.2f} | {share:.2f} |")
        if "out.weight" in st:
            print(f"|   (untied output table norm {out[name]['output_table']:.2f}) | | | | | | |")
    json.dump(out, open(RES / "norms_check.json", "w"), indent=1)


if __name__ == "__main__":
    main()

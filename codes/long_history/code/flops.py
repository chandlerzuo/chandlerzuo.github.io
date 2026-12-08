"""Analytic FLOP counts for every arm, recomputed from the arm's exact training segments.

Per layer and token, the projections cost 24 d^2 FLOPs (QKV 6d^2, output 2d^2, FFN 16d^2);
every attended (query, key) pair costs 4d (scores 2d + weighted values 2d); every predicted
position costs 2 d V for the full-catalog softmax (doubled with the cosine head). Training
counts 3x the forward pass (forward + backward) for every label pass, including all epochs
and, for fine-tuned arms, the run they started from. Embedding lookups, layer norms, the
user-vector update and validation are ignored (all are small). Inference counts one forward
pass over the last L events plus one softmax row: the cost of serving one request.
"""
import numpy as np

from train import label_runs, make_segments

D, N_LAYERS = 64, 2


def pairs(n, w):
    """Attended pairs in a causal band of width w over n tokens."""
    n = np.asarray(n, dtype=np.float64)
    return np.where(n <= w, n * (n + 1) / 2, w * (w + 1) / 2 + (n - w) * w)


def widths(L, arch):
    return [np.inf, np.inf] if arch == "sasrec" else [(L + 2) // 2, (L + 1) // 2]


def forward_flops(n_tokens_per_seq, n_pred, L, arch, V, head="dot"):
    n = np.asarray(n_tokens_per_seq, dtype=np.float64)
    lin = n.sum() * 24 * D * D * N_LAYERS
    att = sum(pairs(n, w).sum() for w in widths(L, arch)) * 4 * D
    out = n_pred * 2 * D * V * (2 if "cos" in head else 1)
    return lin + att + out


def inference_flops(cfg, V):
    L, arch = cfg["L"], cfg.get("arch", "ours")
    return float(forward_flops([L], 1, L, arch, V, cfg.get("head", "dot")))


def training_flops(cfg, ev, cfgs, _cache={}):
    """cfgs: name -> config of every arm (to add the cost of an --init arm)."""
    key = cfg["name"]
    if key in _cache:
        return _cache[key]
    L, arch = cfg["L"], cfg.get("arch", "ours")
    lo = 0 if cfg["window"] == "all" else ev.t_val - int(float(cfg["window"]) * 86400)
    a, b, _ = label_runs(ev, lo, ev.t_val, cfg.get("label_frac", 1.0), cfg.get("seed", 0))
    chunk = arch == "sasrec" or "chunk" in cfg.get("ablate", "")
    S = cfg.get("S", 0) or (L if chunk else max(32, L))
    s0, ta, tb, _ = make_segments(ev, a, b, L, S, "sasrec" if chunk else "ours")
    per_epoch = forward_flops(tb - s0, float((tb - ta + 1).sum()), L, arch, ev.n_items,
                              cfg.get("head", "dot"))
    # cost of the checkpoint that is kept (best validation epoch), not of the epochs after it
    total = 3 * per_epoch * cfg.get("best_epoch", cfg.get("epochs", 1))
    if cfg.get("init"):
        total += training_flops(cfgs[cfg["init"]], ev, cfgs)
    _cache[key] = float(total)
    return _cache[key]


def tag(cfg, cfgs=None):
    """Arm label: user ID, years of training labels, epochs, history length (+ architecture)."""
    if cfg.get("init") and cfgs:
        base = tag(cfgs[cfg["init"]])
        return f"{base} + {cfg['epochs']} ep on last 1y at L={cfg['L']}"
    yrs = {"30": "1mo", "91": "3mo", "365": "1y", "1461": "4y", "all": "28y"}[str(cfg["window"])]
    frac = cfg.get("label_frac", 1.0)
    if frac < 1:
        yrs = f"{round(frac * 100)}% of {yrs}"
    ep = f"{cfg.get('epochs', 1)} ep"
    if cfg["regime"] == "shuffle" and str(cfg["window"]) == "all" and frac == 1:
        ep += " (shuffled)"
    t = f"{'ID' if cfg['uid'] else 'no ID'}, {yrs}, {ep}, L={cfg['L']}"
    if cfg.get("arch", "ours") == "sasrec":
        t = "SASRec: " + t
    elif cfg.get("ablate"):
        t = "RoPE-RT: " + t
    if cfg.get("ablate"):
        t += f" [+ {cfg['ablate']}]"
    if cfg.get("head", "dot") != "dot":
        t += f", head {cfg['head']}"
    return t

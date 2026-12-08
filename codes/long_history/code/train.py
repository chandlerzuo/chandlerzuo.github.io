"""Train and evaluate one arm of the long-history experiment.

Every arm uses the same next-item model: a 2-layer causal transformer over the user's
last L events (item + rating + time-gap tokens), with an optional per-user ID embedding
added to the output, scored against all items with a tied softmax. Arms differ only in

  --L        history length the model can read (receptive field, exactly L events)
  --window   which labels it is trained on: the last N days before the cutoff, or 'all'
  --uid      whether it has a per-user embedding (parametric memory)
  --regime   'stream': one chronological pass, month by month (recurring training)
             'shuffle': from scratch, shuffled epochs; every arm gets the same budget of
                        label passes (31M = one pass over all labels), and the best of ~30
                        validation checks is kept (no early stopping)

Training labels are events before T_VAL (2022-12-01). Dec 2022 is validation. The model
is then frozen and evaluated on 2023 events; at test time every arm reads the user's
true history up to the event, including Dec 2022 and earlier 2023 events.

Usage: python3 -I train.py --name B_1y_L200 --L 200 --window 365 --regime shuffle
"""
import argparse
import json
import time
from pathlib import Path

import os

import numpy as np

# Fail loudly instead of swapping if the MPS allocator grows past ~60% of the working set.
os.environ.setdefault("PYTORCH_MPS_HIGH_WATERMARK_RATIO", "0.6")
os.environ.setdefault("PYTORCH_MPS_LOW_WATERMARK_RATIO", "0.5")
import torch  # noqa: E402
import torch.nn as nn
import torch.nn.functional as F

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data" / "events.npz"
RES = ROOT / "data" / "results"


# ----------------------------------------------------------------------------- data
class Events:
    def __init__(self):
        d = np.load(DATA)
        self.user_ptr = d["user_ptr"]
        self.item = d["item"].astype(np.int64)
        self.rating = d["rating"].astype(np.int64)
        self.gap = d["gap"].astype(np.int64)
        self.ts = d["ts"]
        self.n_items = int(d["n_items"])
        self.t_val, self.t_test = int(d["t_val"]), int(d["t_test"])
        n = np.diff(self.user_ptr)
        self.n_users = len(n)
        self.uidx = np.repeat(np.arange(self.n_users), n)
        self.ustart = self.user_ptr[self.uidx]  # start index of each event's user

    def eval_targets(self, lo, hi, per_user, seed):
        """Sample <= per_user target events per user with lo <= ts < hi (shared by all arms)."""
        ok = (self.ts >= lo) & (self.ts < hi) & (self.item >= 2) & (np.arange(len(self.ts)) > self.ustart)
        idx = np.flatnonzero(ok)
        rng = np.random.default_rng(seed)
        idx = idx[rng.permutation(len(idx))]
        # rank within user after shuffling, keep the first per_user
        order = np.argsort(self.uidx[idx], kind="stable")
        idx = idx[order]
        u = self.uidx[idx]
        start = np.searchsorted(u, u, side="left")
        keep = (np.arange(len(idx)) - start) < per_user
        return np.sort(idx[keep])


def label_runs(ev, lo, hi, frac=1.0, seed=0):
    """Contiguous runs [a, b] (inclusive, global indices) of label events with lo <= ts < hi,
    split at user boundaries and month boundaries (month id returned for streaming)."""
    ok = (ev.ts >= lo) & (ev.ts < hi) & (np.arange(len(ev.ts)) > ev.ustart)
    if frac < 1.0:  # random subsample of labels; inputs still read the full history
        ok &= np.random.default_rng(seed + 100).random(len(ok)) < frac
    idx = np.flatnonzero(ok)
    month = (ev.ts[idx] // (86400 * 30.4375)).astype(np.int64)
    brk = np.ones(len(idx), bool)
    brk[1:] = (np.diff(idx) != 1) | (ev.uidx[idx[1:]] != ev.uidx[idx[:-1]]) | (np.diff(month) != 0)
    starts = np.flatnonzero(brk)
    ends = np.append(starts[1:], len(idx)) - 1
    return idx[starts], idx[ends], month[starts]


def make_segments(ev, a, b, L, S, arch="ours"):
    """Split each label run into blocks of <= S targets. A block with targets [ta, tb] reads
    inputs [max(user_start, ta - L), tb - 1]; predictions come from inputs ta-1 .. tb-1.
    arch='sasrec': SASRec-style, the block is the L events ending at tb - 1 (so earlier
    targets in the block see fewer events), with full causal attention inside it."""
    lens = b - a + 1
    nblk = (lens + S - 1) // S
    rid = np.repeat(np.arange(len(a)), nblk)
    k = np.arange(len(rid)) - np.repeat(np.cumsum(nblk) - nblk, nblk)
    ta = a[rid] + k * S
    tb = np.minimum(ta + S - 1, b[rid])
    if arch == "sasrec":
        s0 = np.maximum(ev.ustart[ta], tb - L)
    else:
        s0 = np.maximum(ev.ustart[ta], ta - L)
    return s0, ta, tb, rid


def batches(s0, ta, tb, tok_budget, rng, loss_budget=8192):
    """Group segments of similar length into batches of <= tok_budget padded tokens and
    <= loss_budget prediction positions (each one materialises a row of n_items logits)."""
    length = tb - s0  # inputs s0 .. tb-1
    nloss = tb - ta + 1
    order = np.argsort(length + rng.random(len(length)), kind="stable")
    out, cur, cur_max, cur_loss = [], [], 0, 0
    for i in order:
        m = max(cur_max, length[i])
        if cur and (m * (len(cur) + 1) > tok_budget or cur_loss + nloss[i] > loss_budget):
            out.append(np.array(cur))
            cur, m, cur_loss = [], length[i], 0
        cur.append(i)
        cur_max = m
        cur_loss += nloss[i]
    if cur:
        out.append(np.array(cur))
    rng.shuffle(out)
    return out


def collate(ev, s0, ta, tb, sel, device):
    """Right-aligned padded batch. Returns token tensors, loss mask and targets."""
    s0, ta, tb = s0[sel], ta[sel], tb[sel]
    T = int((tb - s0).max())
    B = len(sel)
    off = T - (tb - s0)                          # left padding
    pos = np.arange(T)[None, :] - off[:, None]   # 0.. within segment, <0 = pad
    gidx = s0[:, None] + pos
    pad = pos < 0
    gidx = np.where(pad, 0, gidx)
    items = np.where(pad, 0, ev.item[gidx])
    rat = np.where(pad, 0, ev.rating[gidx])
    gap = np.where(pad, 0, ev.gap[gidx])
    nxt = np.minimum(gidx + 1, len(ev.item) - 1)
    is_loss = (~pad) & (gidx + 1 >= ta[:, None]) & (gidx + 1 <= tb[:, None]) & (ev.item[nxt] >= 2)
    tgt = ev.item[nxt][is_loss]
    users = ev.uidx[s0]
    t = lambda x: torch.from_numpy(np.ascontiguousarray(x)).to(device)
    return t(items), t(rat), t(gap), t(pad), t(is_loss), t(tgt), t(users)


# ---------------------------------------------------------------------------- model
def rope(x, scale=1.0):
    """Rotary position embedding on (B, H, T, Dh). scale < 1 compresses positions
    (position interpolation, used only when serving a longer history than trained on)."""
    T, Dh = x.shape[-2], x.shape[-1]
    inv = 1.0 / (10000 ** (torch.arange(0, Dh, 2, device=x.device).float() / Dh))
    ang = (torch.arange(T, device=x.device).float() * scale)[:, None] * inv[None, :]
    cos, sin = ang.cos(), ang.sin()
    x1, x2 = x[..., 0::2], x[..., 1::2]
    return torch.stack([x1 * cos - x2 * sin, x1 * sin + x2 * cos], -1).flatten(-2)


class Block(nn.Module):
    def __init__(self, d, heads, drop, use_rope=True):
        super().__init__()
        self.h = heads
        self.use_rope = use_rope
        self.ln1, self.ln2 = nn.LayerNorm(d), nn.LayerNorm(d)
        self.qkv, self.o = nn.Linear(d, 3 * d), nn.Linear(d, d)
        self.ff = nn.Sequential(nn.Linear(d, 4 * d), nn.GELU(), nn.Linear(4 * d, d))
        self.drop = nn.Dropout(drop)

    def forward(self, x, mask, scale=1.0):
        B, T, d = x.shape
        q, k, v = self.qkv(self.ln1(x)).view(B, T, 3, self.h, d // self.h).permute(2, 0, 3, 1, 4)
        if self.use_rope:
            q, k = rope(q, scale), rope(k, scale)
        a = F.scaled_dot_product_attention(q, k, v, attn_mask=mask)
        x = x + self.drop(self.o(a.transpose(1, 2).reshape(B, T, d)))
        return x + self.drop(self.ff(self.ln2(x)))


class Rec(nn.Module):
    def __init__(self, n_items, n_users, L, uid, d=64, heads=2, drop=0.2, head="dot",
                 arch="ours", ablate=""):
        super().__init__()
        # ablations of RoPE-RT ('ours') towards SASRec (comma-separated): 'noside' drops the rating and
        # time-gap tokens, 'scale' multiplies item embeddings by sqrt(d), 'abspos' replaces
        # rotary by learned absolute positions (training-segment changes are in make_segments);
        # checks of the input-scale explanation: 'sideinit' starts the rating and time-gap
        # tables at the item scale (std 0.05), 'untie' gives the softmax its own item table
        self.ablate = ablate
        # arch 'ours' = RoPE-RT: item + rating + time-gap tokens, rotary positions, banded attention that
        #   reads exactly the last L events, 2 heads.
        # arch 'sasrec': SASRec-style (Kang & McAuley 2018): item-only tokens scaled by sqrt(d),
        #   learned absolute positions (right-aligned, last event = slot L-1), 1 head, full
        #   causal attention over at most L events.
        self.arch = arch
        if arch == "sasrec":
            heads = 1
        self.pos_interp = False  # sasrec: interpolate the position table when T > L (serving)
        if arch == "sasrec" or "abspos" in ablate:
            self.pos = nn.Embedding(L if arch == "sasrec" else 4 * L + 64, d)
            self.L_pos = L if arch == "sasrec" else 4 * L + 64
        # output head: 'dot' = h . e_i (the main experiment); '+bias' adds a per-item bias b_i;
        # '+cos' adds (W_c h) . e_i/|e_i| (W_c starts at zero), a term h . e_i cannot express
        self.head = head
        if "bias" in head:
            self.ib = nn.Parameter(torch.zeros(n_items))
        if "cos" in head:
            self.Wc = nn.Linear(d, d, bias=False)
            nn.init.zeros_(self.Wc.weight)
        self.item = nn.Embedding(n_items, d, padding_idx=0)
        nn.init.normal_(self.item.weight, std=0.05)
        self.rating = nn.Embedding(11, d)
        self.gap = nn.Embedding(18, d)
        if "sideinit" in ablate:
            nn.init.normal_(self.rating.weight, std=0.05)
            nn.init.normal_(self.gap.weight, std=0.05)
        if "untie" in ablate:
            self.out = nn.Embedding(n_items, d)
            nn.init.normal_(self.out.weight, std=0.05)
        self.blocks = nn.ModuleList([Block(d, heads, drop,
                                           use_rope=(arch != "sasrec" and "abspos" not in ablate))
                                     for _ in range(2)])
        self.ln = nn.LayerNorm(d)
        self.drop = nn.Dropout(drop)
        self.set_L(L)
        self.pos_scale = 1.0
        self.uid = uid
        if uid:  # kept on the CPU, updated by row-wise Adagrad: only users in the batch move
            self.U = np.zeros((n_users, d), np.float32)
            self.U_acc = np.full(n_users, 1e-8, np.float32)

    def set_L(self, L):
        """Receptive field of the 2 banded layers is w1 + w2 - 1 = L events. SASRec attends
        to everything in its (at most L-long) input, so its band is unlimited."""
        if self.arch == "sasrec":
            self.w = [10**9, 10**9]
        else:
            self.w = [(L + 2) // 2, (L + 1) // 2]

    def hidden(self, items, rat, gap, pad, users):
        T = items.shape[1]
        i = torch.arange(T, device=items.device)
        if self.arch == "sasrec":
            if T > self.L_pos and self.pos_interp:
                # position interpolation: squeeze T positions into the L learned slots
                tab = self.pos.weight.T[None]                       # (1, d, L)
                P = F.interpolate(tab, size=T, mode="linear", align_corners=True)[0].T
            else:
                # older events than the table covers all share the earliest slot
                P = self.pos((self.L_pos - T + i).clamp(min=0))
            x = self.drop(self.item(items) * self.item.weight.shape[1] ** 0.5 + P[None])
        else:
            x = self.item(items) * (self.item.weight.shape[1] ** 0.5 if "scale" in self.ablate else 1.0)
            if "noside" not in self.ablate:
                x = x + self.rating(rat) + self.gap(gap)
            if "abspos" in self.ablate:
                x = x + self.pos((self.L_pos - T + i).clamp(min=0))[None]
            x = self.drop(x)
        diff = i[:, None] - i[None, :]
        eye = torch.eye(T, dtype=torch.bool, device=items.device)
        for blk, w in zip(self.blocks, self.w):
            m = ((diff >= 0) & (diff < w))[None, None] & ~pad[:, None, None, :]
            x = blk(x, m | eye, self.pos_scale)  # pads attend to themselves only
        h = self.ln(x)
        if self.uid:
            uu, inv = np.unique(users.cpu().numpy(), return_inverse=True)
            u = torch.from_numpy(self.U[uu]).to(h.device).requires_grad_(self.training)
            h = h + u[torch.from_numpy(inv).to(h.device)][:, None, :]
            return h, (uu, u)
        return h, None

    def logits(self, h):
        z = h @ (self.out.weight if "untie" in self.ablate else self.item.weight).T
        if "cos" in self.head:
            z = z + self.Wc(h) @ F.normalize(self.item.weight, dim=1).T
        if "bias" in self.head:
            z = z + self.ib
        z[:, :2] = -float("inf")  # pad / OOV are never predicted
        return z


def adagrad_rows(model, uu, g, lr):
    """Row-wise Adagrad on the user table (sparse: untouched users do not move).
    uu are the unique users of the batch; g is the gradient summed per unique user."""
    g = g.cpu().numpy()
    model.U_acc[uu] += (g ** 2).mean(1)
    model.U[uu] -= lr * g / np.sqrt(model.U_acc[uu])[:, None]


# ----------------------------------------------------------------------------- eval
@torch.no_grad()
def evaluate(model, ev, targets, L, device, bs=256, score_fn=None):
    """Rank of each target among all items, excluding items the user rated before it.
    score_fn(model, items, rat, gap, pad, users) -> list of (B, n_items) score tensors lets a
    caller rank several scoring variants in one pass; ranks then has shape (n_variants, n)."""
    model.eval()
    s0 = np.maximum(ev.ustart[targets], targets - L)
    ranks = None
    order = np.argsort(targets - s0, kind="stable")
    for j in range(0, len(order), bs):
        sel = order[j:j + bs]
        items, rat, gap, pad, _, _, users = collate(ev, s0, targets, targets, sel, device)
        if score_fn is None:
            h, _ = model.hidden(items, rat, gap, pad, users)
            zs = [model.logits(h[:, -1])]
        else:
            zs = score_fn(model, items, rat, gap, pad, users)
        if ranks is None:
            ranks = np.zeros((len(zs), len(targets)), np.int64)
        rows, cols = [], []
        for r, t in enumerate(targets[sel]):  # mask previously rated items
            seen = ev.item[ev.ustart[t]:t]
            rows.append(np.full(len(seen), r))
            cols.append(seen)
        rows = torch.from_numpy(np.concatenate(rows)).to(device)
        cols = torch.from_numpy(np.concatenate(cols)).to(device)
        tgt = torch.from_numpy(ev.item[targets[sel]]).to(device)
        for v, z in enumerate(zs):
            tz = z.gather(1, tgt[:, None])
            z[rows, cols] = -float("inf")
            ranks[v, sel] = (z > tz).sum(1).cpu().numpy()
    model.train()
    return ranks[0] if score_fn is None else ranks


def metrics(ranks):
    hit = ranks < 10
    return {"hr10": float(hit.mean()),
            "ndcg10": float(np.where(hit, 1 / np.log2(ranks + 2), 0).mean()),
            "mrr": float((1 / (ranks + 1)).mean())}


# ---------------------------------------------------------------------------- train
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--name", required=True)
    ap.add_argument("--L", type=int, required=True)
    ap.add_argument("--window", default="all", help="days before T_VAL, or 'all'")
    ap.add_argument("--uid", action="store_true")
    ap.add_argument("--regime", choices=["stream", "shuffle"], default="shuffle")
    ap.add_argument("--budget", type=float, default=31e6,
                    help="shuffle regime: label passes (epochs = budget / labels); default = one "
                         "pass over all 28 years, the compute of the stream regime")
    ap.add_argument("--n_val", type=int, default=30, help="validation checks per shuffled run")
    ap.add_argument("--lr", type=float, default=1e-3)
    ap.add_argument("--ulr", type=float, default=0.05, help="user-embedding Adagrad lr")
    ap.add_argument("--S", type=int, default=0, help="targets per segment (default max(32, L))")
    ap.add_argument("--tok", type=int, default=65536, help="padded tokens per batch")
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--head", default="dot", choices=["dot", "dot+bias", "dot+cos", "dot+cos+bias"])
    ap.add_argument("--arch", default="ours", choices=["ours", "sasrec"])
    ap.add_argument("--ablate", default="", help="RoPE-RT ('ours') only: noside,scale,abspos,chunk,sideinit,untie")
    ap.add_argument("--epochs", type=int, default=0, help="shuffle regime: fixed epochs (overrides --budget)")
    ap.add_argument("--init", default="", help="start from data/results/<init>.pt (fine-tuning)")
    ap.add_argument("--label_frac", type=float, default=1.0, help="subsample training labels")
    ap.add_argument("--quick", action="store_true", help="small eval sets (debugging)")
    args = ap.parse_args()

    torch.manual_seed(args.seed)
    rng = np.random.default_rng(args.seed)
    device = torch.device("mps" if torch.backends.mps.is_available() else "cpu")
    ev = Events()
    RES.mkdir(parents=True, exist_ok=True)

    val = ev.eval_targets(ev.t_val, ev.t_test, 5, seed=1)
    test = ev.eval_targets(ev.t_test, 2**62, 10, seed=2)
    if args.quick:
        val, test = val[:2000], test[:5000]

    lo = 0 if args.window == "all" else ev.t_val - int(float(args.window) * 86400)
    a, b, month = label_runs(ev, lo, ev.t_val, args.label_frac, args.seed)
    chunk = args.arch == "sasrec" or "chunk" in args.ablate  # SASRec-style training segments
    S = args.S or (args.L if chunk else max(32, args.L))
    s0, ta, tb, rid = make_segments(ev, a, b, args.L, S, "sasrec" if chunk else "ours")
    seg_month = month[rid]
    n_labels = int((tb - ta + 1).sum())
    print(f"[{args.name}] L={args.L} window={args.window} uid={args.uid} regime={args.regime} "
          f"labels={n_labels:,} segments={len(s0):,} val={len(val):,} test={len(test):,}", flush=True)

    model = Rec(ev.n_items, ev.n_users, args.L, args.uid, head=args.head, arch=args.arch,
                ablate=args.ablate).to(device)
    if args.init:  # the band width comes from --L, so a short-trained model can be extended
        ck = torch.load(RES / f"{args.init}.pt", map_location=device, weights_only=False)
        st = ck["state"]
        if "pos.weight" in st and st["pos.weight"].shape != model.pos.weight.shape:
            # extend a SASRec position table: keep the learned slots for the most recent
            # events, give older slots the earliest learned embedding
            old, new = st["pos.weight"], model.pos.weight.detach().clone()
            k = min(len(old), len(new))
            new[-k:] = old[-k:]
            new[:-k] = old[0]
            st = {**st, "pos.weight": new}
        model.load_state_dict(st)
        if args.uid:
            model.U = ck["U"].copy()
    opt = torch.optim.Adam(model.parameters(), lr=args.lr)

    def step(sel):
        items, rat, gap, pad, is_loss, tgt, users = collate(ev, s0, ta, tb, sel, device)
        h, u = model.hidden(items, rat, gap, pad, users)
        loss = F.cross_entropy(model.logits(h[is_loss]), tgt)
        opt.zero_grad(set_to_none=True)
        loss.backward()
        opt.step()
        if u is not None:
            adagrad_rows(model, u[0], u[1].grad, args.ulr)
        return float(loss.detach()), int(is_loss.sum())

    t0, log = time.time(), []
    if args.regime == "stream":
        # one chronological pass: month by month, shuffled within month, never revisited
        months = np.unique(seg_month)
        seen, run = 0, []
        for mi, m in enumerate(months):
            idx = np.flatnonzero(seg_month == m)
            for bsel in batches(s0[idx], ta[idx], tb[idx], args.tok, rng):
                l, n = step(idx[bsel])
                run.append(l)
                seen += n
            if mi % 24 == 0 or mi == len(months) - 1:
                print(f"  month {mi + 1}/{len(months)} labels {seen:,} loss {np.mean(run):.3f} "
                      f"{time.time() - t0:.0f}s", flush=True)
                run = []
        epochs = 1
        vm = metrics(evaluate(model, ev, val, args.L, device))
        log.append({"epoch": 1, **vm})
        print(f"  val {vm}", flush=True)
    else:
        # Equal compute for every arm and no early stopping: train for budget / n_labels
        # epochs, check validation ~n_val times, keep the best checkpoint.
        max_epochs = args.epochs or max(1, int(round(args.budget / n_labels)))
        every = max(1, max_epochs // args.n_val)
        best, best_state, epochs = -1, None, 0
        for ep in range(max_epochs):
            run = []
            for bsel in batches(s0, ta, tb, args.tok, rng):
                run.append(step(bsel)[0])
            epochs = ep + 1
            if epochs % every and epochs != max_epochs:
                continue
            vm = metrics(evaluate(model, ev, val, args.L, device))
            log.append({"epoch": epochs, "train_loss": float(np.mean(run)), **vm})
            print(f"  epoch {epochs}/{max_epochs} loss {np.mean(run):.3f} val {vm} "
                  f"{time.time() - t0:.0f}s", flush=True)
            if vm["ndcg10"] > best:
                best, best_epoch = vm["ndcg10"], epochs
                best_state = {k: v.clone() for k, v in model.state_dict().items()}
                if args.uid:
                    best_U = model.U.copy()
        print(f"  best epoch {best_epoch}/{max_epochs}", flush=True)
        model.load_state_dict(best_state)
        if args.uid:
            model.U = best_U

    train_s = time.time() - t0
    ranks = evaluate(model, ev, test, args.L, device)
    tm = metrics(ranks)
    print(f"  TEST {tm}  train {train_s:.0f}s", flush=True)
    np.savez(RES / f"{args.name}.npz", targets=test, ranks=ranks)
    torch.save({"state": model.state_dict(), "U": model.U if args.uid else None},
               RES / f"{args.name}.pt")
    with open(RES / f"{args.name}.json", "w") as f:
        json.dump({**vars(args), "n_labels": n_labels, "epochs": epochs,
                   "best_epoch": best_epoch if args.regime == "shuffle" else 1, "train_seconds": train_s,
                   "val_log": log, "test": tm}, f, indent=1)


if __name__ == "__main__":
    main()

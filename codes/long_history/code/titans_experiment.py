"""Rolling-window SASRec experiments with test-time neural memory.

The earlier gated-residual arm reads only events older than the recent window. The
MAC/MAG/MAL arms also process recent events through memory. Each example reconstructs
its state from the shared initialization; shuffled batches never share state. See the
README for the paper variants, task-specific choices, and approximations.
"""
import argparse
import json
import time

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

from train import Events, Rec, RES, metrics


class HistoryModel(nn.Module):
    def __init__(self, ev, mode, history=200, chunk=10, unroll=4, dim=32):
        super().__init__()
        self.rec = Rec(ev.n_items, ev.n_users, 10, False, arch="sasrec")
        self.mode, self.history, self.chunk, self.unroll = mode, history, chunk, unroll
        if mode != "none":
            self.read_out = nn.Linear(dim if mode == "titans" else 64, 64, bias=False)
            self.read_gate = nn.Linear(64, 1)
            nn.init.zeros_(self.read_gate.weight)
            nn.init.constant_(self.read_gate.bias, -2.0)
        if mode == "titans":
            self.key = nn.Linear(64, dim, bias=False)
            self.value = nn.Linear(64, dim, bias=False)
            self.query = nn.Linear(64, dim, bias=False)
            self.gates = nn.Linear(64, 3)
            nn.init.zeros_(self.gates.weight)
            with torch.no_grad():
                self.gates.bias.copy_(torch.tensor([-2.0, -2.0, 2.0]))
            self.m1 = nn.Parameter(torch.empty(dim, dim))
            self.m2 = nn.Parameter(torch.empty(dim, dim))
            nn.init.xavier_uniform_(self.m1, gain=0.5)
            nn.init.xavier_uniform_(self.m2, gain=0.5)

    def init_memory(self, batch):
        w1 = self.m1.unsqueeze(0).expand(batch, -1, -1)
        w2 = self.m2.unsqueeze(0).expand(batch, -1, -1)
        return w1, w2, torch.zeros_like(w1), torch.zeros_like(w2)

    @staticmethod
    def memory_read(w1, w2, q):
        a = torch.tanh(torch.bmm(w1, q.unsqueeze(-1)))
        return torch.bmm(w2, a).squeeze(-1)

    def memory_step(self, state, key, value, controls, mask):
        """One minibatch gradient step, exact analytic gradients of sum-of-squares.

        Each event in the chunk is evaluated against the same pre-update weights.
        Masked padding causes no write, decay, or momentum update.
        """
        w1, w2, s1, s2 = state
        m = mask.unsqueeze(-1).to(key.dtype)
        count = m.sum(dim=1).clamp_min(1)
        a = torch.tanh(torch.bmm(key, w1.transpose(1, 2)))
        out = torch.bmm(a, w2.transpose(1, 2))
        error = 2 * (out - value) * m / count.unsqueeze(-1)
        grad2 = torch.bmm(error.transpose(1, 2), a)
        grad1 = torch.bmm((torch.bmm(error, w2) * (1 - a.square())).transpose(1, 2), key)
        pooled = (controls * m).sum(dim=1) / count
        eta = 0.1 * torch.sigmoid(pooled[:, 0]).view(-1, 1, 1)
        decay = 0.01 * torch.sigmoid(pooled[:, 1]).view(-1, 1, 1)
        momentum = 0.99 * torch.sigmoid(pooled[:, 2]).view(-1, 1, 1)
        ns1, ns2 = momentum * s1 - eta * grad1, momentum * s2 - eta * grad2
        active = mask.any(dim=1).view(-1, 1, 1)
        return (torch.where(active, (1 - decay) * w1 + ns1, w1),
                torch.where(active, (1 - decay) * w2 + ns2, w2),
                torch.where(active, ns1, s1), torch.where(active, ns2, s2))

    def forward(self, recent, pad, older, older_mask):
        h, _ = self.rec.hidden(recent, recent, recent, pad, None)
        h = h[:, -1]
        if self.mode == "none":
            return self.rec.logits(h)
        # A position-free item input, normalized to avoid the input-scale issue in the post.
        x = F.normalize(self.rec.item(older), dim=-1)
        if self.mode == "mean":
            # A simple recurrent-state control: exponential decay, computed in parallel.
            ages = torch.arange(older.shape[1] - 1, -1, -1, device=older.device)
            weights = (0.99 ** ages).unsqueeze(0) * older_mask
            r = (x * weights.unsqueeze(-1)).sum(dim=1) / weights.sum(dim=1, keepdim=True).clamp_min(1)
        else:
            keys = F.normalize(self.key(x), dim=-1)
            values, controls = self.value(x), self.gates(x)
            state = self.init_memory(len(recent))
            total_chunks = (older.shape[1] + self.chunk - 1) // self.chunk
            burn = max(0, total_chunks - self.unroll) if self.training else total_chunks
            for c in range(total_chunks):
                if self.training and burn and c == burn:
                    has_burn = older_mask[:, :burn * self.chunk].any(dim=1).view(-1, 1, 1)
                    initial = self.init_memory(len(recent))
                    state = tuple(torch.where(has_burn, old, fresh)
                                  for old, fresh in zip(state, initial))
                sl = slice(c * self.chunk, min((c + 1) * self.chunk, older.shape[1]))
                if c < burn:
                    with torch.no_grad():
                        state = self.memory_step(state, keys[:, sl], values[:, sl],
                                                 controls[:, sl], older_mask[:, sl])
                else:
                    state = self.memory_step(state, keys[:, sl], values[:, sl],
                                             controls[:, sl], older_mask[:, sl])
            q = F.normalize(self.query(h), dim=-1)
            r = self.memory_read(state[0], state[1], q)
            init = self.init_memory(len(recent))
            r = r - self.memory_read(init[0], init[1], q)
        h = h + torch.sigmoid(self.read_gate(h)) * self.read_out(r)
        return self.rec.logits(h)


def batch_data(ev, targets, history, device, chunk=10):
    """All inputs precede each target; older events are disjoint from recent ten."""
    starts = ev.ustart[targets]
    recent_start = np.maximum(starts, targets - 10)
    length = targets - recent_start
    width = int(length.max())
    idx = targets[:, None] - width + np.arange(width)[None, :]
    pad = idx < starts[:, None]
    recent = np.where(pad, 0, ev.item[np.maximum(idx, 0)])
    old_len = np.minimum(history, recent_start - starts)
    old_width = int(old_len.max()) if len(old_len) else 0
    # Align chunks to the end of history independently of other examples in the batch.
    old_width = max(chunk, ((old_width + chunk - 1) // chunk) * chunk)
    old_idx = recent_start[:, None] - old_width + np.arange(old_width)[None, :]
    old_mask = (old_idx >= starts[:, None]) & (old_idx >= recent_start[:, None] - history)
    older = np.where(old_mask, ev.item[np.maximum(old_idx, 0)], 0)
    convert = lambda x: torch.from_numpy(np.ascontiguousarray(x)).to(device)
    return convert(recent), convert(pad), convert(older), convert(old_mask)


@torch.no_grad()
def evaluate(model, ev, targets, device, batch_size, history=None):
    model.eval()
    ranks = np.empty(len(targets), dtype=np.int64)
    for start in range(0, len(targets), batch_size):
        tg = targets[start:start + batch_size]
        z = model(*batch_data(ev, tg, model.history if history is None else history,
                              device, model.chunk))
        y = torch.as_tensor(ev.item[tg], device=device)
        tz = z.gather(1, y[:, None]).clone()
        rows, cols = [], []
        for row, t in enumerate(tg):
            seen = ev.item[ev.ustart[t]:t]
            rows.append(np.full(len(seen), row, dtype=np.int64))
            cols.append(seen)
        z[torch.from_numpy(np.concatenate(rows)).to(device),
          torch.from_numpy(np.concatenate(cols)).to(device)] = -torch.inf
        ranks[start:start + len(tg)] = (z > tz).sum(dim=1).cpu().numpy()
    return ranks


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--name", required=True)
    p.add_argument("--mode", choices=["none", "mean", "titans", "mac", "mag", "mal"], required=True)
    p.add_argument("--init", default="S_G_w365_L10")
    p.add_argument("--history", type=int, default=200)
    p.add_argument("--chunk", type=int, default=10)
    p.add_argument("--unroll", type=int, default=4)
    p.add_argument("--epochs", type=int, default=2)
    p.add_argument("--labels", type=int, default=65536, help="random training labels per epoch; 0=all")
    p.add_argument("--batch", type=int, default=256)
    p.add_argument("--eval-batch", type=int, default=256)
    p.add_argument("--lr", type=float, default=0.0002)
    p.add_argument("--seed", type=int, default=0)
    p.add_argument("--quick", action="store_true")
    a = p.parse_args()
    torch.manual_seed(a.seed)
    rng = np.random.default_rng(a.seed)
    device = torch.device("mps" if torch.backends.mps.is_available() else "cpu")
    ev = Events()
    ix = np.arange(len(ev.ts))
    candidates = np.flatnonzero((ev.ts >= ev.t_val - 365 * 86400) & (ev.ts < ev.t_val)
                                & (ix > ev.ustart) & (ev.item >= 2))
    del ix
    val = ev.eval_targets(ev.t_val, ev.t_test, 5, seed=1)
    test = ev.eval_targets(ev.t_test, 2**62, 10, seed=2)
    if a.quick:
        val, test = val[:512], test[:1024]
    if a.mode in ("mac", "mag", "mal"):
        from titans_variants import TitansVariants
        model = TitansVariants(ev, a.mode, a.history, a.chunk, a.unroll).to(device)
    else:
        model = HistoryModel(ev, a.mode, a.history, a.chunk, a.unroll).to(device)
    checkpoint = torch.load(RES / (a.init + ".pt"), map_location=device, weights_only=False)
    model.rec.load_state_dict(checkpoint["state"])
    opt = torch.optim.Adam(model.parameters(), lr=a.lr)
    log, best, best_state = [], -1, None
    t0 = time.time()
    training_seconds = 0.0
    print(f"device={device} mode={a.mode} candidates={len(candidates)} val={len(val)} test={len(test)}", flush=True)
    for epoch in range(a.epochs):
        n = min(a.labels or len(candidates), len(candidates))
        chosen = rng.choice(candidates, size=n, replace=False)
        model.train()
        total = 0.0
        epoch_start = time.time()
        for start in range(0, n, a.batch):
            tg = chosen[start:start + a.batch]
            z = model(*batch_data(ev, tg, a.history, device, a.chunk))
            loss = F.cross_entropy(z, torch.as_tensor(ev.item[tg], device=device))
            if not torch.isfinite(loss):
                raise RuntimeError(f"nonfinite loss at epoch {epoch + 1}, label {start}")
            opt.zero_grad(set_to_none=True)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            opt.step()
            total += float(loss.detach()) * len(tg)
        epoch_seconds = time.time() - epoch_start
        training_seconds += epoch_seconds
        vranks = evaluate(model, ev, val, device, a.eval_batch)
        vm = metrics(vranks)
        log.append({"epoch": epoch + 1, "train_loss": total / n, "train_seconds": epoch_seconds, **vm})
        print(f"epoch={epoch + 1} loss={total / n:.5f} val={vm['ndcg10']:.6f} seconds={time.time() - t0:.1f}", flush=True)
        if vm["ndcg10"] > best:
            best = vm["ndcg10"]
            best_state = {k: v.detach().cpu().clone() for k, v in model.state_dict().items()}
            best_epoch = epoch + 1
    model.load_state_dict(best_state)
    eval_start = time.time()
    ranks = evaluate(model, ev, test, device, a.eval_batch)
    test_seconds = time.time() - eval_start
    if a.mode != "none":
        ranks_empty = evaluate(model, ev, test, device, a.eval_batch, history=0)
    else:
        ranks_empty = ranks
    result = {"config": vars(a), "n_train_candidates": len(candidates), "best_epoch": best_epoch,
              "validation": log, "test": metrics(ranks), "test_without_older_history": metrics(ranks_empty),
              "training_seconds": training_seconds, "test_seconds": test_seconds,
              "seconds": time.time() - t0}
    np.savez(RES / (a.name + ".npz"), targets=test, ranks=ranks, ranks_empty=ranks_empty)
    torch.save({"state": best_state, "config": vars(a)}, RES / (a.name + ".pt"))
    with open(RES / (a.name + ".json"), "w") as f:
        json.dump(result, f, indent=2)
    print(json.dumps(result, indent=2), flush=True)


if __name__ == "__main__":
    main()

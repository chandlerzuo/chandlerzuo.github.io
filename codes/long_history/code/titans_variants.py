"""MAC, MAG and MAL Titans integration paths for the MovieLens experiment.

Implements the architectural paths in Titans section 4 using the existing SASRec
backbone and recommender head. See README for the task-specific dimensions, chunked
inner-gradient approximation, learned persistent prefix, and truncated backprop.
"""
import math

import torch
import torch.nn as nn
import torch.nn.functional as F

from train import Rec


class TitansVariants(nn.Module):
    def __init__(self, ev, mode, history=200, chunk=10, unroll=4,
                 dim=32, persistent=4, kernel=4):
        super().__init__()
        if mode not in ("mac", "mag", "mal"):
            raise ValueError(mode)
        if chunk != 10:
            raise ValueError("these variants align 10-event chunks to the SASRec window")
        if kernel < 1 or persistent < 1:
            raise ValueError("kernel and persistent prefix must be positive")
        self.rec = Rec(ev.n_items, ev.n_users, 10, False, arch="sasrec")
        self.mode, self.history, self.chunk, self.unroll = mode, history, chunk, unroll
        self.dim, self.kernel, self.n_persistent = dim, kernel, persistent
        self.persistent = nn.Parameter(torch.randn(persistent, 64) * 0.05)
        self.input_norm = nn.LayerNorm(64)
        self.key = nn.Linear(64, dim, bias=False)
        self.value = nn.Linear(64, dim, bias=False)
        self.query = nn.Linear(64, dim, bias=False)
        self.convs = nn.ModuleDict({name: nn.Conv1d(dim, dim, kernel, groups=dim)
                                    for name in ("key", "value", "query")})
        self.pointwise = nn.ModuleDict({name: nn.Linear(dim, dim, bias=False)
                                       for name in ("key", "value", "query")})
        # Initially the causal convolution is the identity; all taps are trainable.
        for conv in self.convs.values():
            nn.init.zeros_(conv.weight)
            nn.init.zeros_(conv.bias)
            with torch.no_grad():
                conv.weight[:, 0, -1] = 1
        for mix in self.pointwise.values():
            nn.init.eye_(mix.weight)
        self.controls = nn.Linear(64, 3)
        nn.init.zeros_(self.controls.weight)
        with torch.no_grad():
            self.controls.bias.copy_(torch.tensor([-2.0, -2.0, 2.0]))
        self.m1 = nn.Parameter(torch.empty(dim, dim))
        self.m2 = nn.Parameter(torch.empty(dim, dim))
        nn.init.xavier_uniform_(self.m1, gain=0.5)
        nn.init.xavier_uniform_(self.m2, gain=0.5)
        self.memory_out = nn.Linear(dim, 64, bias=False)
        if mode != "mal":
            self.memory_norm = nn.LayerNorm(64)
            self.output_gate = nn.Linear(64, 64)
            self.output_proj = nn.Linear(64, 64, bias=False)

    def init_memory(self, batch):
        w1 = self.m1.unsqueeze(0).expand(batch, -1, -1)
        w2 = self.m2.unsqueeze(0).expand(batch, -1, -1)
        return w1, w2, torch.zeros_like(w1), torch.zeros_like(w2)

    @staticmethod
    def read(state, q):
        """Read a batch of queries; q has shape [batch, length, dim]."""
        w1, w2 = state[:2]
        return torch.bmm(F.silu(torch.bmm(q, w1.transpose(1, 2))), w2.transpose(1, 2))

    def project(self, x, name, carry=None):
        """Causal depthwise + pointwise convolution, SiLU and query/key normalization."""
        layer, conv = getattr(self, name), self.convs[name]
        x = layer(x).transpose(1, 2)
        if carry is None:
            carry = x.new_zeros(x.shape[0], x.shape[1], self.kernel - 1)
        whole = torch.cat((carry, x), dim=-1)
        out = F.silu(self.pointwise[name](conv(whole).transpose(1, 2)))
        if name in ("key", "query"):
            out = F.normalize(out, dim=-1)
        tail = whole[:, :, -(self.kernel - 1):] if self.kernel > 1 else whole[:, :, :0]
        return out, tail

    def update_chunk(self, state, keys, values, controls, valid, queries=None):
        """Apply the paper's token-dependent momentum/decay recurrence in a chunk.

        Per-token associative gradients are evaluated at the chunk-start weights,
        as in the chunked approximation of §3.2. Recurrences and optional reads are
        sequential so read i cannot use a later token from the same chunk.
        """
        w1, w2, s1, s2 = state
        pre = torch.bmm(keys, w1.transpose(1, 2))
        sig = torch.sigmoid(pre)
        act = F.silu(pre)
        error = 2 * (torch.bmm(act, w2.transpose(1, 2)) - values)
        grad2 = error.unsqueeze(-1) * act.unsqueeze(-2)
        silu_grad = sig * (1 + pre * (1 - sig))
        back = torch.bmm(error, w2) * silu_grad
        grad1 = back.unsqueeze(-1) * keys.unsqueeze(-2)
        eta = torch.where(valid, 0.1 * torch.sigmoid(controls[..., 0]), 0.0)
        alpha = torch.where(valid, 0.01 * torch.sigmoid(controls[..., 1]), 0.0)
        # Work in log space: token-dependent momentum can be arbitrarily close to zero.
        log_rho = torch.where(valid, math.log(0.99) + F.logsigmoid(controls[..., 2]), 0.0)
        log_beta = torch.log1p(-alpha)
        log_r = torch.cumsum(log_rho, dim=1)
        log_b = torch.cumsum(log_beta, dim=1)
        length = keys.shape[1]
        causal = torch.ones(length, length, dtype=torch.bool, device=keys.device).tril()
        wr = torch.exp((log_r[:, :, None] - log_r[:, None, :]).masked_fill(~causal, -torch.inf))
        wb = torch.exp((log_b[:, :, None] - log_b[:, None, :]).masked_fill(~causal, -torch.inf))

        def scan_matrix(w, s, grad):
            batch, _, d, _ = grad.shape
            grad = grad.reshape(batch, length, d * d)
            s_all = (torch.exp(log_r)[:, :, None] * s.reshape(batch, 1, d * d)
                     - torch.bmm(wr * eta[:, None, :], grad))
            writes = s_all * valid.unsqueeze(-1)
            if queries is None:
                last = (torch.exp(log_b[:, -1, None]) * w.reshape(batch, d * d)
                        + torch.bmm(wb[:, -1:, :], writes).squeeze(1))
                return last.reshape(batch, d, d), s_all[:, -1].reshape(batch, d, d), None
            w_all = (torch.exp(log_b)[:, :, None] * w.reshape(batch, 1, d * d)
                     + torch.bmm(wb, writes)).reshape(batch, length, d, d)
            return w_all[:, -1], s_all[:, -1].reshape(batch, d, d), w_all

        new_w1, new_s1, all_w1 = scan_matrix(w1, s1, grad1)
        new_w2, new_s2, all_w2 = scan_matrix(w2, s2, grad2)
        reads = None
        if queries is not None:
            hidden = F.silu(torch.einsum("btij,btj->bti", all_w1, queries))
            reads = torch.einsum("btij,btj->bti", all_w2, hidden) * valid.unsqueeze(-1)
        return (new_w1, new_w2, new_s1, new_s2), reads

    def splice_initial(self, state, valid_burn):
        """Keep init gradients for rows that had no real burn-in tokens."""
        initial = self.init_memory(len(valid_burn))
        has_burn = valid_burn.any(dim=1).view(-1, 1, 1)
        return tuple(torch.where(has_burn, old, fresh) for old, fresh in zip(state, initial))

    def chunk_slices(self, length):
        # Group from the right, keeping the last ten events together even with a prefix.
        first = length % self.chunk
        starts = ([0] if first else []) + list(range(first, length, self.chunk))
        ends = ([first] if first else []) + list(range(first + self.chunk, length + 1, self.chunk))
        return [slice(a, b) for a, b in zip(starts, ends)]

    def attend(self, inputs, valid, prefix, memory_tokens=False):
        """Causal attention; MAC memory token i is visible only from events >= i."""
        batch, length, _ = inputs.shape
        if memory_tokens:
            # [persistent prefix, memory reads, current event tokens]
            p, t = prefix, (length - prefix) // 2
            base = torch.zeros(length, length, dtype=torch.bool, device=inputs.device)
            base[:p, :p] = torch.ones(p, p, dtype=torch.bool, device=inputs.device).tril()
            base[p:p + t, :p] = True
            base[p:p + t, p:p + t] = torch.ones(t, t, dtype=torch.bool, device=inputs.device).tril()
            base[p + t:, :p] = True
            base[p + t:, p:p + t] = torch.ones(t, t, dtype=torch.bool, device=inputs.device).tril()
            base[p + t:, p + t:] = torch.ones(t, t, dtype=torch.bool, device=inputs.device).tril()
        else:
            base = torch.ones(length, length, dtype=torch.bool, device=inputs.device).tril()
        eye = torch.eye(length, dtype=torch.bool, device=inputs.device)
        mask = (base[None, None] & valid[:, None, None, :]) | eye[None, None]
        x = inputs
        for block in self.rec.blocks:
            x = block(x, mask)
        return self.rec.ln(x)

    def event_inputs(self, recent, pad, older, older_mask):
        # A fixed recent width keeps chunk boundaries independent of batch composition.
        if recent.shape[1] < 10:
            n = 10 - recent.shape[1]
            recent = F.pad(recent, (n, 0))
            pad = F.pad(pad, (n, 0), value=True)
        ids = torch.cat((older, recent), dim=1)
        valid = torch.cat((older_mask, ~pad), dim=1)
        positions = torch.arange(ids.shape[1], device=ids.device) % 10
        x = self.rec.item(ids) * math.sqrt(64) + self.rec.pos(positions)[None]
        x = self.rec.drop(x) * valid.unsqueeze(-1)
        return x, valid

    def add_persistent_to_stream(self, x, valid):
        """Place P immediately before each row's first event, after left padding."""
        batch, length, _ = x.shape
        p = self.n_persistent
        out = torch.cat((x.new_zeros(batch, p, 64), x), dim=1)
        mask = torch.cat((valid.new_zeros(batch, p), valid), dim=1)
        start = length + p - valid.sum(dim=1) - p
        positions = start[:, None] + torch.arange(p, device=x.device)[None]
        out = out.scatter(1, positions[:, :, None].expand(-1, -1, 64),
                          self.persistent[None].expand(batch, -1, -1))
        mask = mask.scatter(1, positions, True)
        return out, mask, positions

    def output_combine(self, h, memory):
        """Nonlinear gated combination with the residual used in §4.4."""
        memory = self.memory_norm(self.memory_out(memory))
        return h + self.output_proj(F.silu(self.output_gate(h)) * memory)

    def scan(self, x, valid, need_reads):
        """Input-driven memory for MAG and MAL, including persistent prefix."""
        source = self.input_norm(x) * valid.unsqueeze(-1)
        keys, _ = self.project(source, "key")
        values, _ = self.project(source, "value")
        queries, _ = self.project(source, "query")
        controls = self.controls(source)
        slices = self.chunk_slices(x.shape[1])
        burn = max(0, len(slices) - self.unroll) if self.training else len(slices)
        state = self.init_memory(len(x))
        all_reads = []
        for c, sl in enumerate(slices):
            if self.training and burn and c == burn:
                state = self.splice_initial(state, valid[:, :sl.start])
            if c < burn:
                with torch.no_grad():
                    state, reads = self.update_chunk(state, keys[:, sl], values[:, sl],
                                                     controls[:, sl], valid[:, sl],
                                                     queries[:, sl] if need_reads else None)
            else:
                state, reads = self.update_chunk(state, keys[:, sl], values[:, sl],
                                                 controls[:, sl], valid[:, sl],
                                                 queries[:, sl] if need_reads else None)
            if need_reads:
                all_reads.append(reads)
        return state, queries, torch.cat(all_reads, dim=1) if need_reads else None

    def mac(self, x, valid):
        """Read previous memory as causal context, write attention outputs, then gate."""
        source = self.input_norm(x) * valid.unsqueeze(-1)
        queries, _ = self.project(source, "query")
        slices = self.chunk_slices(x.shape[1])
        burn = max(0, len(slices) - self.unroll) if self.training else len(slices)
        state = self.init_memory(len(x))
        carry_k = carry_v = carry_yq = None
        last_h = last_q = None
        for c, sl in enumerate(slices):
            if self.training and burn and c == burn:
                state = self.splice_initial(state, valid[:, :sl.start])
            def one_chunk(state, carry_k, carry_v, carry_yq):
                m, cur = valid[:, sl], x[:, sl]
                read_before = self.memory_out(self.read(state, queries[:, sl]))
                p = self.persistent[None].expand(len(x), -1, -1)
                pvalid = m.new_ones(len(x), self.n_persistent)
                tokens = torch.cat((p, read_before, cur), dim=1)
                mask = torch.cat((pvalid, m, m), dim=1)
                h = self.attend(tokens, mask, self.n_persistent, memory_tokens=True)[:, -cur.shape[1]:]
                h = h * m.unsqueeze(-1)
                write = self.input_norm(h) * m.unsqueeze(-1)
                keys, carry_k = self.project(write, "key", carry_k)
                values, carry_v = self.project(write, "value", carry_v)
                out_q, carry_yq = self.project(write, "query", carry_yq)
                state, _ = self.update_chunk(state, keys, values, self.controls(write), m)
                return state, carry_k, carry_v, carry_yq, h, out_q
            if c < burn:
                with torch.no_grad():
                    state, carry_k, carry_v, carry_yq, last_h, last_q = one_chunk(state, carry_k, carry_v, carry_yq)
            else:
                state, carry_k, carry_v, carry_yq, last_h, last_q = one_chunk(state, carry_k, carry_v, carry_yq)
        memory = self.read(state, last_q[:, -1:])[:, 0]
        return self.output_combine(last_h[:, -1], memory)

    def forward(self, recent, pad, older, older_mask):
        x, valid = self.event_inputs(recent, pad, older, older_mask)
        if self.mode == "mac":
            return self.rec.logits(self.mac(x, valid))
        stream, stream_valid, persistent_positions = self.add_persistent_to_stream(x, valid)
        state, queries, reads = self.scan(stream, stream_valid, need_reads=self.mode == "mal")
        prefix = self.persistent[None].expand(len(x), -1, -1)
        prefix_valid = valid.new_ones(len(x), self.n_persistent)
        if self.mode == "mag":
            short = self.attend(torch.cat((prefix, x[:, -10:]), dim=1),
                                torch.cat((prefix_valid, valid[:, -10:]), dim=1), self.n_persistent)
            h = short[:, -1]
            memory = self.read(state, queries[:, -1:])[:, 0]
            return self.rec.logits(self.output_combine(h, memory))
        # MAL: memory processes each token before attention, with a residual around
        # the memory layer. The prefix outputs correspond to their actual positions.
        p_read = reads.gather(1, persistent_positions[:, :, None].expand(-1, -1, self.dim))
        p_tokens = prefix + self.memory_out(p_read)
        recent_tokens = x[:, -10:] + self.memory_out(reads[:, -10:])
        short = self.attend(torch.cat((p_tokens, recent_tokens), dim=1),
                            torch.cat((prefix_valid, valid[:, -10:]), dim=1), self.n_persistent)
        return self.rec.logits(short[:, -1])

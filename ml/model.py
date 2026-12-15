"""Recurrent-depth set transformer and conditional pointer decoder.

No learned ID/position embeddings for documents. Every output position addresses a
row of external memory. The input representation is invariant to document order.
"""

import torch
from torch import nn


def unit(x):
    return x / (x.square().sum(-1, True) + 1e-9).sqrt()


def features(q, qh, d, dh, n):
    # Late interaction keeps the per-query-token evidence, including rare names.
    qv, dv = unit(qh), unit(dh)
    valid = ((q != 0) & (q != 101) & (q != 102)).float()
    dm = ((d != 0) & (d != 101) & (d != 102)).float()
    pos = torch.arange(d.shape[1], device=d.device)[None, :]
    title = ((pos > 0) & (pos <= n[:, None])).float()
    qt = unit((qh * (q > 0).float().unsqueeze(-1)).sum(1))
    dt = unit((dh * (d > 0).float().unsqueeze(-1)).sum(1))
    names = unit((dh * title.unsqueeze(-1)).sum(1))
    sim = (
        (qv @ dv.flatten(0, 1).T)
        .reshape(q.shape[0], q.shape[1], d.shape[0], d.shape[1])
        .transpose(1, 2)
    )
    exact = (q[:, None, :, None] == d[None, :, None, :]).float()
    a = (sim * dm[None, :, None, :]).amax(-1)
    b = (sim * title[None, :, None, :]).amax(-1)
    c = (exact * dm[None, :, None, :]).amax(-1)
    e = (exact * title[None, :, None, :]).amax(-1)

    def centered(x):
        return 2 * x - x.amax(1, keepdim=True) - x.mean(1, keepdim=True)

    matches = torch.stack((a, b, c, e, centered(a), centered(b), centered(c), centered(e)), dim=-1)
    dense = torch.stack((qt @ dt.T, qt @ names.T), -1)
    return qv, valid, qt, dt, matches, dense


class Block(nn.Module):
    def __init__(self, w):
        super().__init__()
        self.norm = nn.LayerNorm(w)
        self.qkv = nn.Linear(w, w * 3)
        self.out = nn.Linear(w, w)
        self.mlp = nn.Sequential(
            nn.LayerNorm(w),
            nn.Linear(w, 2 * w),
            nn.GELU(),
            nn.Dropout(0.1),
            nn.Linear(2 * w, w),
        )

    def forward(self, state, live):
        h = self.norm(state)
        b, s, w = h.shape
        q, k, v = self.qkv(h).reshape(b, s, 3, 4, -1).permute(2, 0, 3, 1, 4).unbind(0)
        attn = (q @ k.transpose(-1, -2)) * (q.shape[-1] ** -0.5)
        attn = (attn + (live[:, None, None, :] - 1) * 10000).softmax(-1)
        state = state + self.out((attn @ v).transpose(1, 2).reshape(b, s, w))
        return state + self.mlp(state)


class Reasoner(nn.Module):
    def __init__(
        self, depth=4, shared=True, w=96, contextual=False, projected=False, ordered=False
    ):
        super().__init__()
        self.depth = depth
        self.masked_training = False
        self.tokens = nn.Linear(384, 20)
        self.interact = nn.Sequential(nn.Linear(28, 36), nn.GELU(), nn.Linear(36, 24), nn.GELU())
        self.query = nn.Sequential(nn.Dropout(0.17), nn.Linear(384, 64), nn.GELU())
        self.keys = nn.Linear(384, 32)
        self.init = nn.Sequential(nn.Linear(48 + 64 + 32 + 2 + 1, w), nn.LayerNorm(w))
        self.focus = nn.Linear(64, w)
        # An optional relation branch compares each document with the question
        # and the previous evidence set. No row index or topic ID is learned.
        if projected:
            from related import Projection

            self.projection = Projection().requires_grad_(False)
            self.affinity = nn.Sequential(nn.Linear(5, 48), nn.GELU(), nn.Linear(48, w))
        if contextual:
            self.semantics = nn.Sequential(nn.Dropout(0.11), nn.Linear(384, 64), nn.LayerNorm(64))
            self.bridge = nn.Sequential(nn.Linear(256, w), nn.GELU(), nn.Linear(w, w))
        if ordered:
            # Learn which visible position, if any, a follow-up asks about.
            # These features encode the order of a prior answer only.
            self.address = nn.Sequential(
                nn.Dropout(0.10), nn.Linear(384, 64), nn.GELU(), nn.Linear(64, 4 * w)
            )
        self.mix = nn.Parameter(torch.tensor(-1.0))
        self.blocks = nn.ModuleList(Block(w) for _ in range(1 if shared else depth))
        self.norm = nn.LayerNorm(w)
        self.relevance = nn.Linear(w, 1)
        self.read = nn.Linear(w, w)
        self.write = nn.Linear(w, w)
        self.decoder = nn.Sequential(nn.Linear(w * 3 + 1, 64), nn.GELU(), nn.Linear(64, 1))
        self.stop = nn.Sequential(nn.Linear(w * 3 + 1, 64), nn.GELU(), nn.Linear(64, 1))

    def encode(self, qv, valid, qt, dt, matches, dense, prior, live):
        b, s, t, _ = matches.shape
        positions = prior
        prior = (positions > 0).float()
        tokens = self.tokens(qv * 10)[:, None, :, :].expand(-1, s, -1, -1)
        aligned = self.interact(torch.cat([tokens, matches * 3], -1))
        mask = valid[:, None, :, None]
        maximum = (aligned + (mask - 1) * 100).amax(2)
        mean = (aligned * mask).sum(2) / mask.sum(2).clamp(min=1)
        query = self.query(qt * 12)
        product = self.keys(qt * 10)[:, None] * self.keys(dt * 10)[None]
        init = self.init(
            torch.cat(
                [
                    maximum,
                    mean,
                    query[:, None].expand(-1, s, -1),
                    product,
                    dense * 5,
                    prior[:, :, None] * 3,
                ],
                -1,
            )
        )
        if hasattr(self, "projection"):
            # Pretrained on positive evidence pairs. The recurrent model still
            # scores every source and can decline a high-similarity distractor.
            self.projection.eval()
            dq = self.projection(qt)
            dd = self.projection(dt)
            similarity = dq @ dd.T
            reference = unit(prior @ dd)
            history = reference @ dd.T
            if self.training and not self.masked_training:
                # An easier curriculum keeps the original similarity distribution.
                mean = similarity.mean(1, True)
                peak = similarity.amax(1, True)
            else:
                mean = (similarity * live).sum(1, True) / live.sum(1, True).clamp(min=1)
                peak = (similarity + (live - 1) * 100).amax(1, True)
            extra = torch.stack(
                [
                    similarity,
                    similarity - mean,
                    similarity - peak,
                    history,
                    (reference * dq).sum(1, True).expand(-1, s),
                ],
                -1,
            )
            init = init + self.affinity(extra * 6)
        if hasattr(self, "bridge"):
            doc = self.semantics(dt * 12)
            question = self.semantics(qt * 12)
            prev = (prior @ doc) / prior.sum(1, keepdim=True).clamp(min=1)
            rel = torch.cat(
                [
                    doc[None].expand(b, -1, -1),
                    question[:, None] * doc[None],
                    prev[:, None] * doc[None],
                    prev[:, None].expand(-1, s, -1),
                ],
                -1,
            )
            init = init + self.bridge(rel)
        if hasattr(self, "address"):
            last = (positions == positions.amax(1, True)).float() * prior
            tags = torch.stack([(positions == i).float() for i in (1, 2, 3)] + [last], -1)
            cues = self.address(qt * 12).reshape(b, 4, -1)
            init = init + tags @ cues
        initial = torch.cat([self.focus(query)[:, None], init], 1)
        mask = torch.cat([torch.ones_like(live[:, :1]), live], 1)
        state = initial
        mix = self.mix.sigmoid()
        scores = []
        for i in range(self.depth):
            state = self.blocks[i % len(self.blocks)]((1 - mix) * state + mix * initial, mask)
            hidden = self.norm(state)
            scores.append(self.relevance(hidden[:, 1:]).squeeze(-1) + (live - 1) * 10000)
        return hidden, torch.stack(scores, 1)

    def predict(self, memory, base, h, written, available, i):
        s = available.shape[1]
        step = torch.ones_like(available[:, :1]) * i
        dec = torch.cat(
            [
                memory,
                h[:, None].expand(-1, s, -1),
                written[:, None].expand(-1, s, -1),
                step.unsqueeze(-1).expand(-1, s, -1),
            ],
            -1,
        )
        z = base + self.decoder(dec).squeeze(-1) + (available - 1) * 10000
        read = (z.softmax(1).unsqueeze(-1) * memory).sum(1)
        stop = self.stop(torch.cat([h, written, read, step], -1))
        return torch.cat([z, stop], 1), read

    def forward(
        self, qv, valid, qt, dt, matches, dense, prior, live, teacher=None, return_state=False
    ):
        hidden, scores = self.encode(qv, valid, qt, dt, matches, dense, prior, live)
        s = live.shape[1]
        memory = hidden[:, 1:]
        h = hidden[:, 0]
        written = torch.zeros_like(h)
        available = live
        logits = []
        for i in range(3):
            out, read = self.predict(memory, scores[:, -1], h, written, available, i)
            logits.append(out)
            z = out[:, :-1]
            if i < 2:
                index = teacher[:, i] if teacher is not None else z.argmax(1)
                one = (torch.arange(s, device=live.device)[None] == index[:, None]).float()
                written = written + self.write((memory * one.unsqueeze(-1)).sum(1))
                available = available * (1 - one)
                h = h + self.read(read)
        if return_state:
            return torch.stack(logits, 1), scores, hidden[:, 0]
        return torch.stack(logits, 1), scores


class Browser(nn.Module):
    def __init__(self, net):
        super().__init__()
        self.net = net

    def forward(self, q, qh, d, dh, n, prior):
        return self.net(*features(q, qh, d, dh, n), prior, torch.ones_like(prior))

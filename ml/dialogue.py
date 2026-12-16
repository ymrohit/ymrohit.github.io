"""Source-independent evidence pointers with multi-head attention over a short dialogue.

The extra decision is to use the token-level planner's proposal as it stands.
There are no document-specific parameters or indices embedded in the graph.
"""

import torch
from torch import nn
from model import unit, Block
from dialogue_encoding import WINDOW, SLOTS


class Conversation(nn.Module):
    def __init__(self, width=96, heads=6, depth=1, drop=0.14):
        super().__init__()
        self.depth = depth
        self.heads = heads
        w = width
        self.register_buffer("age", torch.arange(WINDOW)[None, :])
        self.register_buffer("rank", torch.eye(WINDOW))
        self.semantic = nn.Sequential(nn.Linear(384, 64), nn.LayerNorm(64))
        self.query = nn.Sequential(nn.Dropout(drop), nn.Linear(384, w), nn.LayerNorm(w), nn.GELU())
        self.earlier = nn.Sequential(nn.Linear(64 * 4 + WINDOW + 8, w), nn.GELU(), nn.Linear(w, w))
        self.question = nn.Linear(w, w)
        self.weight = nn.Linear(w, heads)
        # In addition to content attention read from both ends of a
        # variable-length discussion. Position channels are topic independent.
        self.n_read = heads + 7
        self.tag = nn.Linear(w, self.n_read * (SLOTS + 1))
        self.read = nn.Linear(w, w)
        self.make = nn.Sequential(
            nn.Linear(64 * 3 + self.n_read * (SLOTS + 1 + 1) + w + 6, w),
            nn.LayerNorm(w),
            nn.GELU(),
            nn.Linear(w, w),
        )
        self.summary = nn.Sequential(nn.Linear(64 + 2 * w + 3, w), nn.LayerNorm(w))
        if depth:
            self.block = Block(w)
        self.norm = nn.LayerNorm(w)
        self.score = nn.Sequential(nn.Linear(w, 64), nn.GELU(), nn.Linear(64, 1))
        self.count = nn.Sequential(nn.Linear(w * 3, 128), nn.GELU(), nn.Linear(128, 5))

    def forward(self, query, records, questions, history, turns, visible=None):
        # history is a collection of one-hot pointers in actual presentation order,
        # ordered newest turn first. No learned record identities or fixed roster.
        b = query.shape[0]
        s = records.shape[0]
        if visible is None:
            visible = torch.ones_like(history[:, 0, 0])
        history = history * visible[:, None, None, :]
        q = self.query(query * 12)
        qs = self.semantic(query * 12)
        docs = self.semantic(records * 12)
        old = self.semantic(questions * 12)
        refs = history.sum(2)
        valid = history.sum(-1)
        sizes = valid.sum(-1)
        pos = torch.cat(
            (
                history,
                (
                    history
                    * (
                        sizes[:, :, None, None]
                        == torch.arange(1, SLOTS + 1, device=query.device)[None, None, :, None]
                    ).float()
                ).sum(2, keepdim=True),
            ),
            2,
        )
        multi = (sizes > 1).float()
        flags = torch.stack(
            (
                (sizes > 0).float(),
                multi,
                (sizes > 2).float(),
                (self.age == turns.sum(-1, True) - 1).float(),
                (self.age == turns.sum(-1, True) - 2).float() * turns,
                (multi.cumsum(-1) == 1).float() * multi,
                (query[:, None] * questions).sum(-1),
                (unit(refs @ records) * query[:, None]).sum(-1),
            ),
            -1,
        )
        spans = (refs @ docs) / sizes.clamp(min=1)[:, :, None]
        clock = self.rank[None].expand(b, -1, -1)
        cues = torch.cat(
            (old, old * qs[:, None], spans, spans * qs[:, None], clock * 4, flags * 4), -1
        )
        key = self.earlier(cues)
        raw = self.weight(torch.tanh(key + self.question(q)[:, None]))
        # Mask all padding, including a completely empty conversation.
        attn = (raw.transpose(1, 2) + (turns[:, None] - 1) * 1000).softmax(-1) * turns[:, None]
        distance = turns.sum(-1, True) - 1 - self.age
        # Explicit relative offsets are also available when several turns
        # mention similar topics. The query learns which readouts to use.
        address = (
            torch.stack(
                (
                    (distance == 0).float(),
                    (distance == 1).float(),
                    (distance == 2).float(),
                    (self.age == 0).float().expand(b, -1),
                    (self.age == 1).float().expand(b, -1),
                    (self.age == 2).float().expand(b, -1),
                    flags[:, :, 5],
                ),
                1,
            )
            * turns[:, None]
        )
        reads = torch.cat((attn, address), 1)
        hints = (reads @ pos.reshape(b, WINDOW, -1)).reshape(b, self.n_read, SLOTS + 1, s)
        aligned = hints.reshape(b, -1, s).transpose(1, 2)
        match = (self.tag(q)[:, None] * aligned).sum(-1)
        semantic = unit(reads @ (refs @ records)) @ records.T
        retrieved = (attn[:, 0, :, None] * spans).sum(1)
        topic = self.read((attn.mean(1)[:, :, None] * key).sum(1))
        similarities = query @ records.T
        early = (refs * turns[:, :, None]).sum(1)
        stats = torch.stack(
            (
                similarities,
                similarities - (similarities + (visible - 1) * 100).amax(1, True),
                refs[:, 0],
                early.clamp(max=1),
                match,
                early / 4,
            ),
            -1,
        )
        items = self.make(
            torch.cat(
                [
                    docs[None].expand(b, -1, -1),
                    qs[:, None] * docs[None],
                    retrieved[:, None] * docs[None],
                    aligned * 4,
                    semantic.transpose(1, 2) * 5,
                    q[:, None].expand(-1, s, -1),
                    stats * 4,
                ],
                -1,
            )
        )
        summary = self.summary(
            torch.cat(
                [q, topic, retrieved, turns.sum(1, True) / 4, sizes[:, :1], multi.sum(1, True)], -1
            )
        )
        h = torch.cat([summary[:, None], items], 1)
        keep = torch.cat((torch.ones_like(visible[:, :1]), visible), 1)
        for _ in range(self.depth):
            h = self.block(h, keep)
        out = self.norm(h)
        scores = self.score(out[:, 1:]).squeeze(-1) + match + (visible - 1) * 10000
        read = (scores.softmax(-1)[:, :, None] * out[:, 1:]).sum(1)
        action = self.count(torch.cat((out[:, 0], q, read), -1))
        return scores, action

"""Select a displayed list item from the question tokens and displayed history."""

import argparse
import hashlib
import json
import os
import time
from pathlib import Path

import numpy as np
import onnx
import torch
from dialogue_encoding import SLOTS, WINDOW, WORK, Vectors, normalise
from list_examples import labels, normal, reserved
from torch import nn
from torch.nn import functional as F


class Reader(nn.Module):
    def __init__(self):
        super().__init__()
        self.tokens = nn.Sequential(
            nn.LayerNorm(384),
            nn.Linear(384, 80),
            nn.GELU(),
            nn.Dropout(0.12),
        )
        self.scores = nn.Linear(80, 4)
        self.net = nn.Sequential(
            nn.LayerNorm(320),
            nn.Dropout(0.2),
            nn.Linear(320, 96),
            nn.GELU(),
            nn.LayerNorm(96),
            nn.Dropout(0.16),
            nn.Linear(96, 10),
        )

    def logits(self, states, mask=None):
        h = self.tokens(states)
        a = self.scores(h).transpose(1, 2)
        if mask is not None:
            a = a.masked_fill(~mask[:, None, :], -10000.0)
        weighted = a.softmax(-1) @ h
        scores = self.net(weighted.flatten(1))
        return scores[:, :6], scores[:, 6:]

    def forward(self, states, history):
        # Queries name a list and a position independently. Neither classifier
        # knows any record identities. Project the probabilities back onto
        # actual records using the order in which the reader saw them.
        slots, scope = self.logits(states)
        slots, scope = slots.softmax(-1), scope.softmax(-1)
        valid = history.sum(-1)
        size = valid.sum(-1)
        complete = (valid[:, :, 0] * valid[:, :, 1] == 1).float()
        running = complete.cumsum(-1)

        def newest(mask):
            return mask * (mask.cumsum(-1) == 1).float()

        latest = newest(complete)
        oldest = complete * (running == complete.sum(-1, keepdim=True)).float()
        pairs = newest(complete * (size == 2).float())
        triples = newest(complete * (size == 3).float())
        turns = torch.stack((latest, oldest, pairs, triples), 1)
        attention = (turns * scope.unsqueeze(-1)).sum(1)
        tail = (size.unsqueeze(-1) == torch.arange(1, SLOTS + 1, device=size.device)).float()
        # Count visits to individual items since each list appeared. A
        # reference to "the other one" has no unique location when more
        # than one item is still available.
        singles = history.sum(2) * (size == 1).float().unsqueeze(-1)
        visited = (singles.cumsum(1) > 0).float()
        remaining = (history * (1 - visited.unsqueeze(2))).sum(-1)
        unique = remaining * (remaining.sum(-1, keepdim=True) == 1).float()
        position = slots[:, None, 1:4] + slots[:, None, 4:5] * tail + slots[:, None, 5:] * unique
        weights = attention.unsqueeze(-1) * position
        return (history * weights.unsqueeze(-1)).sum((1, 2))


def fingerprint(rows):
    raw = json.dumps(rows, ensure_ascii=False, separators=(",", ":")).encode()
    return hashlib.sha256(raw).hexdigest()


def features(queries):
    # Run one question at a time, just like the dynamic quantization in the tab.
    vec = Vectors()
    t = time.monotonic()
    tokens = vec.tokenizer([normalise(q) for q in queries], truncation=True, max_length=98)[
        "input_ids"
    ]
    states = torch.zeros((len(tokens), max(map(len, tokens)), 384), dtype=torch.float16)
    for i, ids in enumerate(tokens):
        ids = np.asarray(ids)[None]
        h = vec.encoder.run(None, {"words": vec.vocab[ids], "mask": np.ones(ids.shape, dtype="f")})[
            0
        ][0]
        states[i, : len(h)] = torch.from_numpy(h)
        if (i + 1) % 10000 == 0:
            print(i + 1, round(time.monotonic() - t, 2), flush=True)
    return states


def train(path, rows, seed=543, epochs=16):
    os.environ.setdefault("CUBLAS_WORKSPACE_CONFIG", ":4096:8")
    torch.use_deterministic_algorithms(True)
    device = "cuda" if torch.cuda.is_available() else "cpu"
    torch.set_num_threads(1)
    torch.manual_seed(seed)
    x = features([q for q, *_ in rows]).to(device)
    mask = x.abs().amax(-1) != 0
    y = torch.tensor([slot for _, slot, _ in rows], device=device)
    z = torch.tensor([scope for _, _, scope in rows], device=device)
    net = Reader().to(device).train()
    opt = torch.optim.AdamW(net.parameters(), lr=0.002, weight_decay=0.025)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=epochs, eta_min=0.00008)
    for epoch in range(epochs):
        loss_sum = 0
        for j in torch.randperm(len(rows), device=device).chunk((len(rows) + 255) // 256):
            a, b = net.logits(x[j].float(), mask[j])
            scope = F.cross_entropy(b, z[j], ignore_index=-1, reduction="sum")
            loss = F.cross_entropy(a, y[j]) + 0.55 * scope / (z[j] >= 0).sum().clamp_min(1)
            if not torch.isfinite(loss):
                raise ValueError("Non-finite loss")
            opt.zero_grad(set_to_none=True)
            loss.backward()
            opt.step()
            loss_sum += loss.item() * len(j)
        sched.step()
        if epoch % 4 == 3 or epoch + 1 == epochs:
            print(epoch + 1, round(loss_sum / len(rows), 5), flush=True)
    info = {
        "rows": len(rows),
        "sha256": fingerprint(rows),
        "seed": seed,
        "epochs": epochs,
        "params": sum(p.numel() for p in net.parameters()),
    }
    torch.save({"info": info, "state": net.cpu().state_dict()}, path)
    print(info)
    return net.eval()


def restore(path):
    checkpoint = torch.load(path, map_location="cpu", weights_only=True)
    net = Reader()
    net.load_state_dict(checkpoint["state"])
    return net.eval(), checkpoint["info"]


def export(checkpoint, path):
    reader, info = restore(checkpoint)
    torch.onnx.export(
        reader,
        (torch.zeros(1, 9, 384), torch.zeros(1, WINDOW, SLOTS, 12)),
        path,
        input_names=["wordStates", "history"],
        output_names=["address"],
        dynamic_axes={
            "wordStates": {1: "wordCount"},
            "history": {3: "sources"},
            "address": {1: "sources"},
        },
        opset_version=17,
        dynamo=False,
    )
    onnx.checker.check_model(onnx.load(path), full_check=True)
    return info


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def manifest(graph, info):
    return {
        "sha256": digest(graph),
        "bytes": graph.stat().st_size,
        "encoder": {
            name: digest(Path("public/v3", name))
            for name in ("encoder.onnx", "vocab.txt", "words.bin")
        },
        "window": WINDOW,
        "slots": SLOTS,
        "training": info,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    choice = parser.add_mutually_exclusive_group()
    choice.add_argument("--retrain", action="store_true")
    choice.add_argument("--repack", action="store_true")
    args = parser.parse_args()
    release = json.loads(Path("ml/list-model.json").read_text())
    graph = Path("public/v3/positions.onnx")
    rows = labels()
    blocked = reserved()
    assert not blocked.intersection(normal(q) for q, *_ in rows)
    info = release["training"]
    assert len(rows) == info["rows"] and fingerprint(rows) == info["sha256"]
    assert manifest(graph, info) == release
    print(len(rows), "training examples, no exact test prompts, verified model and encoder hashes")
    if not (args.repack or args.retrain):
        return
    checkpoint = WORK / ("retrain-positions.pt" if args.retrain else "positions.pt")
    if args.retrain:
        train(checkpoint, rows, info["seed"], info["epochs"])
    candidate = WORK / "replay-positions.onnx"
    training = export(checkpoint, candidate)
    rebuilt = manifest(candidate, training)
    print(
        candidate,
        rebuilt["sha256"],
        "matches release" if rebuilt == release else "differs, repeat browser checks",
    )
    if args.repack:
        assert rebuilt == release


if __name__ == "__main__":
    main()

"""Train a subword dual encoder for the short interval before MiniLM is ready.

The compact vocabulary and two projections encode live evidence as well as questions.
No record IDs, answer strings, example queries or answer pointers are exported.
Run from the root with python ml/first_reader.py. Full inference is independent.
"""

from collections import Counter
from pathlib import Path
import argparse
import json
import math
import random
import re
import struct
import unicodedata
import numpy as np
import torch
import torch.nn.functional as F
from torch import nn

from release import normal, questions

OUT = Path("public/v3")
WORK = Path(".training/first")
ACTIONS = ("unknown", "one", "two", "three", "cv", "start")
MAX_FEATURES = 10240
D = 38


def words(s):
    s = "".join(
        c for c in unicodedata.normalize("NFD", s.lower()) if unicodedata.category(c) != "Mn"
    )
    return re.findall(r"[a-z0-9]+", s)


def terms(word, robust=False):
    stem = "^" + word + "$"
    yield "=" + word
    if robust and len(word) >= 3:
        yield "~" + "".join(sorted(word))
    for width in (3, 4):
        for start in range(len(stem) + 1 - width):
            yield stem[start : start + width]


def sources():
    docs = json.loads((OUT / "evidence.json").read_text())
    return {d["id"]: d["title"].replace(" · CV", "") + ". " + d["text"] for d in docs}


def reserved():
    # Keep the release evaluations independent of training. Only exact
    # normalised de-duplication uses the versioned questions.
    exclude = set()
    for path in sorted(Path("tests").glob("*.txt")):
        for row in path.read_text().splitlines():
            if "|" in row:
                exclude.add(normal(row.split("|")[1]))
    return exclude


def first_questions(exclude):
    old = questions(False, False, True, True, True, True, True) + questions(
        True, True, False, True, True, True, True
    )
    rows = {}
    for q, target, prior in sorted(set(old)):
        if not prior:
            rows[q] = (target, 1)
    for file in (
        "discussion-training",
        "discussion-links",
        "conversation-examples",
        "clarifications",
        "contrast",
        "cross-checks",
        "limits",
        "interview-depth",
        "topic-swaps",
        "applications",
        "brief-questions",
        "reader-examples",
        "first-visit",
    ):
        for line in Path("ml", file + ".txt").read_text().splitlines():
            parts = line.split("|")
            context, target, texts = parts if len(parts) == 3 else ("*", *parts)
            if context != "*":
                continue
            for text in texts.split(";"):
                rows[text.lower().strip()] = (
                    "" if target == "-" else target,
                    7 if file == "first-visit" else 3,
                )
    for d in json.loads((OUT / "evidence.json").read_text()):
        title = d["title"].replace(" · CV", "").lower()
        for pattern in [
            "the main idea of {}",
            "what does {} do exactly",
            "tell me a little about {}",
            "what's the point of {}",
            "i'd like to hear about {}",
            "can i learn about {}",
            "basic explanation of {}",
            "describe {} to a beginner",
            "give me the highlights from {}",
        ]:
            rows.setdefault(pattern.format(title), (d["id"], 1))
    return [(q, t, n) for q, (t, n) in sorted(rows.items()) if q and normal(q) not in exclude]


def noisy(q, rng):
    parts = words(q)
    which = [i for i, w in enumerate(parts) if len(w) > 3 and w.isalpha()]
    if which:
        idx = rng.choice(which)
        word = parts[idx]
        p = rng.randrange(0, len(word) - 1)

        def change(kind):
            if kind < 0.56:
                return word[p : p + 2][::-1]
            if kind < 0.81:
                return word[p + 1]
            if kind < 0.90:
                return word[p] + word[p : p + 2]
            return chr(rng.randrange(97, 123)) + word[p + 1]

        parts[idx] = word[:p] + change(rng.random()) + word[p + 2 :]
    return " ".join(parts)


def delegate_exclusions(rows):
    """Leave ordered contrasts to the planner that sees the whole sentence.

    The generator deliberately pairs the excluded subject with evidence
    about a different one. These are useful deferrals for a commutative
    encoder. The full model retains the original supervision.
    """
    from dataset import examples

    ordinary = set(examples(False))
    contrasts = {normal(q) for q, _, _ in set(examples(True)).difference(ordinary) if normal(q)}
    stems = sorted(contrasts.difference(normal(q) for q, _, _ in ordinary))

    def task(q, t):
        key = normal(q)
        return "" if any(text in key for text in stems) else t

    return [(q, task(q, t), w) for q, t, w in rows]


def curriculum(seed, robust=False, coverage=False, ordered=False, scope=False, readers=False):
    rng = random.Random(seed)
    exclude = reserved()
    base = first_questions(exclude)
    if coverage:
        from contrast_examples import cases

        base += [(q, t, w) for q, t, w in cases() if normal(q) not in exclude]
    if scope:
        # Deferrals teach the short encoder to let the complete model
        # evaluate access, unpublished numbers and uncertain outcomes.
        from answerability import drills, startup_examples

        base += [(q, t, w) for q, t, w in startup_examples() if normal(q) not in exclude]
        base += [(q, "", 3) for negative, q in drills() if negative and normal(q) not in exclude]
    if robust:
        extra = []
        for line in Path("ml/phone.txt").read_text().splitlines():
            label, items = line.split("|")
            extra.extend(
                (q, "" if label == "-" else label, 15)
                for q in items.split(";")
                if normal(q) not in exclude
            )
        base = base + extra
    if readers:
        for line in Path("ml/site-questions.txt").read_text().splitlines():
            label, items = line.split("|")
            base.extend(
                (q, "" if label == "-" else label, 12)
                for q in items.split(";")
                if normal(q) not in exclude
            )
    if ordered:
        base = delegate_exclusions(base)

    def target(t):
        if t.startswith("@"):
            return (ACTIONS.index(t[1:]), ())
        docs = tuple(t.split())
        return (len(docs), docs)

    rows = {}
    split = random.Random(503)
    dev = [(q, target(t)) for q, t, _ in base if split.random() < 0.06]
    held = {normal(q) for q, _ in dev}
    base = [(q, t, n) for q, t, n in base if normal(q) not in held]
    exclude.update(held)
    for q, t, weight in base:
        y = target(t)
        rows[q] = y
        for i in range(weight - 1 + int(rng.random() < (0.87 if robust else 0.31)) + int(not t)):
            pre = rng.choice(
                (
                    "",
                    "",
                    "yo",
                    "hey",
                    "can i ask",
                    "please",
                    "quick",
                    "ok",
                    "could u tell me",
                    "so",
                    "hi",
                    "actually",
                )
            )
            end = rng.choice(
                (
                    "",
                    "",
                    "pls",
                    "please",
                    "now",
                    "btw",
                    "for me",
                    "ty",
                    "for rohit",
                    "bro",
                    "thanks",
                )
            )
            variant = noisy(q, rng) if rng.random() < 0.69 else q
            if robust and rng.random() < 0.56:
                tokens = words(variant)
                candidates = [j for j, w in enumerate(tokens) if len(w) > 2 and w.isalpha()]
                if candidates:
                    j = rng.choice(candidates)
                    w = tokens[j]
                    loc = rng.randrange(len(w) - 1)
                    tokens[j] = w[:loc] + w[loc : loc + 2][::-1] + w[loc + 2 :]
                variant = " ".join(tokens)
            text = " ".join(s for s in (pre, variant, end) if s)
            if normal(text) not in exclude:
                rows.setdefault(text, y)
    return rows, dev, base


def vocabulary(base, docs, robust=False):
    counts = Counter()
    for q in [q for q, _, _ in base] + list(docs.values()):
        counts.update(term for w in words(q) for term in terms(w, robust))
    # Unambiguous whole-word features share a table with character features.
    ordered = sorted(counts, key=lambda t: (not t.startswith(("=", "~")), -counts[t], t))
    return {t: i + 1 for i, t in enumerate(ordered[: 24576 if robust else MAX_FEATURES])}


def features(text, vocab, robust=False):
    lookup = Counter()
    for w in words(text):
        for t in terms(w, robust):
            term = vocab.get(t)
            if term:
                scale = (2 * len(w) - 1) ** -0.5
                if t.startswith("="):
                    scale = 0.65 if robust else 1.3
                if t.startswith("~"):
                    scale = 1.75
                lookup[term] += scale
    norm = max(1.0, math.sqrt(sum(v * v for v in lookup.values())))
    return [(k, v / norm) for k, v in lookup.items()] or [(0, 0.0)]


def arrays(texts, vocab, device, robust=False):
    data = [features(text, vocab, robust) for text in texts]
    width = max(map(len, data))
    ids = np.zeros((len(data), width), dtype=np.int32)
    weights = np.zeros((len(data), width), dtype="f")
    for i, row in enumerate(data):
        ids[i, : len(row)], weights[i, : len(row)] = zip(*row)
    return torch.as_tensor(ids, device=device), torch.as_tensor(weights, device=device)


class Reader(nn.Module):
    def __init__(self, n):
        super().__init__()
        self.table = nn.Embedding(n + 1, D, padding_idx=0)
        nn.init.normal_(self.table.weight, std=0.08)
        self.question = nn.Linear(D, D)
        self.source = nn.Linear(D, D)
        self.hidden = nn.Linear(D + 7, 64)
        self.action = nn.Linear(64, len(ACTIONS))

    def embed(self, x):
        ids, weights = x
        return (self.table(ids) * weights.unsqueeze(-1)).sum(1)

    def forward(self, question, docs):
        q = self.embed(question)
        d = self.embed(docs)
        qv = F.normalize(self.question(F.dropout(q, 0.12, self.training)), dim=1)
        dv = F.normalize(self.source(F.dropout(d, 0.055, self.training)), dim=1)
        score = qv @ dv.T
        nearest = score.detach().topk(4).values
        signals = torch.cat([(nearest - 0.4), nearest[:, :-1] - nearest[:, 1:]], dim=1)
        inputs = torch.cat([F.dropout(q, 0.23, self.training), signals * 3], dim=1)
        return self.action(F.gelu(self.hidden(inputs))), score


def export(net, vocab, path):
    arrays = []
    sizes = []
    for key, layer in net.state_dict().items():
        a = layer.detach().cpu().numpy()
        scale = float(np.max(np.abs(a))) / 127.0
        data = np.clip(np.rint(a / max(scale, 1e-9)), -127, 127).astype(np.int8)
        arrays.append(data.tobytes())
        sizes.append((key, list(a.shape), scale))
    header = json.dumps(
        dict(terms=list(vocab), params=sizes, actions=ACTIONS), separators=(",", ":")
    ).encode()
    path.write_bytes(struct.pack("<I", len(header)) + header + b"".join(arrays))
    print("exported", path, path.stat().st_size, "bytes")


def train(args):
    torch.manual_seed(args.seed)
    torch.set_float32_matmul_precision("high")
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    global D
    if args.robust:
        D = 56
    train_rows, dev, base = curriculum(
        args.seed, args.robust, args.coverage, args.ordered, args.scope, args.readers
    )
    docs = sources()
    vocab = vocabulary(base, docs, args.robust)
    print(
        len(train_rows),
        "examples",
        len(dev),
        "dev",
        len(vocab),
        "features",
        str(device),
        flush=True,
    )
    targets = list(train_rows.values()) + [target for _, target in dev]
    x = arrays([*train_rows, *(q for q, _ in dev)], vocab, device, args.robust)
    text = arrays(docs.values(), vocab, device, args.robust)
    shape = (len(targets), len(docs))
    flags = np.zeros(shape, dtype="f")
    weights = np.zeros(shape, dtype="f")
    for i, (label, keys) in enumerate(targets):
        for j, k in enumerate(keys):
            flags[i, list(docs).index(k)] = 1
            weights[i, list(docs).index(k)] = (1 if not j else 0.72) / (1 + (len(keys) - 1) * 0.72)
    gold = torch.tensor(flags, device=device)
    weight = torch.tensor(weights, device=device)
    y = torch.tensor([y for y, _ in targets], device=device)
    net = Reader(len(vocab)).to(device)
    opt = torch.optim.AdamW(
        net.parameters(), lr=0.006, weight_decay=0.04, fused=device.type == "cuda"
    )
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, args.epochs, eta_min=0.00045)
    val = torch.arange(len(train_rows), len(targets), device=device)

    def batch(idx):
        return net(tuple(field[idx] for field in x), text)

    for epoch in range(args.epochs):
        net.train()
        for idx in torch.randperm(len(train_rows), device=device).split(512):
            choice, score = batch(idx)
            loss = F.cross_entropy(choice, y[idx], label_smoothing=0.015)
            # Learn the count separately from ranking. Negative examples should
            # have no strong neighbours, even if their wording looks familiar.
            order = F.cross_entropy(score * 19, weight[idx], reduction="none")
            outside = (score - gold[idx] * 2).max(1).values
            floor = (0.58 - score).clamp_min(0).square() * gold[idx]
            bound = torch.where(y[idx].eq(0) | y[idx].gt(3), 0.10, 0.32)
            loss = loss + (order + 5 * (floor.sum(1) + (outside - bound).relu().square())).mean()
            opt.zero_grad(set_to_none=True)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(net.parameters(), 3.0)
            opt.step()
        sched.step()
        if epoch % 4 == 0 or epoch == args.epochs - 1:
            with torch.no_grad():
                net.eval()
                a, score = batch(val)
                top = a.argmax(1)
                hit = gold[val].gather(1, score.topk(3).indices)
                useful = (top >= 1) & (top <= 3)
                exact = (top == y[val]) & (
                    hit.cumsum(1).gather(1, (top.clamp(1, 3) - 1).unsqueeze(1)).squeeze(1)
                    == gold[val].sum(1)
                )
                print(
                    epoch + 1,
                    "exact",
                    round(exact.float().mean().item(), 4),
                    "unknowns",
                    (useful & y[val].eq(0)).sum().item(),
                    "/",
                    y[val].eq(0).sum().item(),
                    flush=True,
                )
    WORK.mkdir(parents=True, exist_ok=True)
    export(net, vocab, WORK / (args.name + ".bin"))
    torch.save(
        dict(params=net.state_dict(), vocab=vocab, robust=args.robust), WORK / (args.name + ".pt")
    )
    (WORK / (args.name + ".dev.json")).write_text(json.dumps(dev))
    (WORK / (args.name + ".training.txt")).write_text("\n".join(train_rows) + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--epochs", type=int, default=29)
    parser.add_argument("--seed", type=int, default=817)
    parser.add_argument("--name", default="reader")
    parser.add_argument("--robust", action="store_true")
    parser.add_argument("--coverage", action="store_true")
    parser.add_argument("--ordered", action="store_true")
    parser.add_argument("--scope", action="store_true")
    parser.add_argument("--readers", action="store_true")
    train(parser.parse_args())

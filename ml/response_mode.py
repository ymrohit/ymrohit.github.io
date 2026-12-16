"""Learn what to do with a question, independently of the subject it refers to.

The same pooled MiniLM representation as the browser worker is used here.
Source selection is always run and the output never contains text or record IDs.
"""

from collections import Counter
import hashlib
import json
from pathlib import Path
import random
import struct
import torch
from torch import nn
import torch.nn.functional as F
from dialogue_encoding import Vectors
from first_reader import first_questions, reserved, noisy, WORK
from release import normal

ACTIONS = [
    "other",
    "plain",
    "define",
    "why",
    "proof",
    "example",
    "method",
    "cv",
    "start",
    "reset",
    "back",
    "experience",
    "unknown",
]


def supervision(orientation=False):
    rng = random.Random(501)
    exclude = reserved()
    samples = {}
    base = first_questions(exclude)
    tagged = {}
    for path in [
        "discussion-links",
        "discussion-training",
        "reader-examples",
        "conversation-examples",
        "clarifications",
        "topic-swaps",
        "contrast",
        "cross-checks",
        "limits",
    ]:
        for row in Path("ml", path + ".txt").read_text().splitlines():
            context, target, phrases = row.split("|")
            if context != "*":
                for phrase in phrases.split(";"):
                    tagged[phrase] = "other" if target != "-" else "unknown"
    direct = {}
    for q, target, weight in base:
        if target.startswith("@"):
            direct[q] = target[1:]
        elif weight > 1:
            tagged[q] = "other" if target else "unknown"
        elif rng.random() < 0.077:
            samples[q] = "other" if target else "unknown"
    for row in Path("ml/request-actions.txt").read_text().splitlines():
        action, phrases = row.split("|")
        for text in phrases.split(";"):
            direct[text.strip()] = action
    for q in Path("ml/plain-examples.txt").read_text().splitlines():
        direct[q] = "plain"
    # Distinguish the request to restate the previous result from a new
    # request that happens to contain the same wording.
    for subject in [
        "algebra",
        "how birds fly",
        "my homework",
        "Einstein's theory",
        "how to become a doctor",
        "how to cook",
        "pro tennis rules",
        "my spreadsheet",
        "French grammar",
        "the decimal system",
        "gravity",
        "the causes of the Great War",
        "my essay",
        "multiplication",
        "quantum mechanics",
        "a poem",
        "my résumé",
        "my tax form",
    ]:
        for pattern in rng.sample(
            [
                "explain {} for beginners",
                "describe {} for a child",
                "I don't understand {}",
                "can you simplify {}",
                "help me with {}",
                "explain {} with no jargon",
                "explain {} in everyday words",
                "make {} simple for me",
                "can you put {} in easy language",
                "what's {} in plain english",
            ],
            6,
        ):
            tagged[pattern.format(subject)] = "unknown"
    for lang in ["Japanese", "Portuguese", "French", "Russian", "Mandarin", "Telugu", "Arabic"]:
        for pattern in [
            "can i have that in {}",
            "answer in {}",
            "please put that into {}",
            "{} please",
            "translate this to {}",
        ]:
            tagged[pattern.format(lang)] = "unknown"
    for audience in [
        "a normal person",
        "a ten year old",
        "a grandparent",
        "a complete novice",
        "someone with no programming experience",
        "an ordinary customer",
        "someone just starting out",
        "a reader without a technical background",
        "a user who's new to this",
        "a nonexpert",
        "somebody outside the industry",
        "people who do not code",
        "an absolute beginner",
    ]:
        for pattern in rng.sample(
            [
                "retell that for {}",
                "give me words {} would understand",
                "explain the last message to {}",
                "say that last bit like you are speaking to {}",
                "for {} please",
                "put it in terms {} can follow",
                "explain like I'm {}",
                "how would you make this understandable for {}",
            ],
            5,
        ):
            direct[pattern.format(audience)] = "plain"
    if orientation:
        for row in Path("ml/orientation.txt").read_text().splitlines():
            action, phrases = row.split("|")
            for text in phrases.split(";"):
                text = text.strip()
                direct[text] = action
                if action in {"start", "back", "reset"}:
                    for mark in ("?", "!", "."):
                        direct[text.rstrip("?.!") + mark] = action
    samples.update(tagged)
    for q, kind in list(direct.items()):
        # Include sentence fragments and minor errors without supplying
        # spelling substitutions to the browser.
        for i in range(2 if kind != "other" else 1):
            pre = rng.choice(["hey", "ok", "no", "please", "um", "so", "", "", ""])
            end = rng.choice(["pls", "mate", "thanks", "please", "if you can", "", "", "", "now"])
            variant = noisy(q, rng) if rng.random() < 0.33 else q
            samples[" ".join(filter(None, [pre, variant, end]))] = kind
    samples.update(direct)
    rows = [(q, a) for q, a in sorted(samples.items()) if q and normal(q) not in exclude]
    assert not any(normal(q) in exclude for q, _ in rows)
    return rows


def train_support(encoder, modes, device):
    from answerability import support_examples

    rows = support_examples(modes)
    texts = [q for q, _ in rows]
    print("support", len(rows), sum(v for _, v in rows), flush=True)
    encoder.embed(texts)
    x = torch.tensor(encoder.matrix(texts), device=device) * 12
    y = torch.tensor([v for _, v in rows], device=device)
    heads = []
    for i, size in enumerate([32, 48, 64, 48, 64, 80]):
        torch.manual_seed(8801 + i * 13)
        net = nn.Sequential(
            nn.Dropout(0.14 + 0.05 * (i % 3)),
            nn.Linear(384, size),
            nn.Tanh(),
            nn.Dropout(0.09),
            nn.Linear(size, 2),
        ).to(device)
        opt = torch.optim.AdamW(net.parameters(), lr=0.009, weight_decay=0.09)
        scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(opt, 20, eta_min=0.0007)
        for _ in range(20):
            for idx in torch.randperm(len(rows), device=device).split(128):
                loss = F.cross_entropy(net(x[idx]), y[idx])
                opt.zero_grad(set_to_none=True)
                loss.backward()
                opt.step()
            scheduler.step()
        net.eval()
        heads.append(net)
    WORK.mkdir(parents=True, exist_ok=True)
    (WORK / "scope.training.txt").write_text("\n".join(texts) + "\n")
    torch.save([net.state_dict() for net in heads], WORK / "scope.pt")
    return heads


def run():
    torch.manual_seed(311)
    torch.set_num_threads(2)
    rows = supervision(orientation=True)
    print("training", len(rows), Counter(a for _, a in rows), flush=True)
    encoder = Vectors()
    texts = [q for q, _ in rows]
    encoder.embed(texts)
    device = "cuda" if torch.cuda.is_available() else "cpu"
    features = torch.tensor(encoder.matrix(texts), device=device) * 12
    y = torch.tensor([ACTIONS.index(a) for _, a in rows], device=device)
    weight = (y.bincount().float() / len(y)).pow(-0.42)
    heads = []
    for i, width in enumerate((48, 64, 80, 48, 64, 80, 48, 64, 80)):
        torch.manual_seed(417 + i * 33)
        net = nn.Sequential(
            nn.Dropout([0.10, 0.18, 0.26][i // 3]),
            nn.Linear(384, width),
            nn.Tanh(),
            nn.Dropout(0.12),
            nn.Linear(width, len(ACTIONS)),
        ).to(device)
        opt = torch.optim.AdamW(net.parameters(), lr=0.01, weight_decay=0.09)
        sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, 28, eta_min=0.001)
        for epoch in range(28):
            for idx in torch.randperm(len(y), device=device).split(128):
                loss = F.cross_entropy(net(features[idx]), y[idx], weight=weight)
                opt.zero_grad(set_to_none=True)
                loss.backward()
                opt.step()
            sched.step()
        net.eval()
        pred = net(features).argmax(1)
        print("train", width, (pred == y).float().mean().item(), flush=True)
        heads.append(net)
    WORK.mkdir(parents=True, exist_ok=True)
    (WORK / "requests.training.txt").write_text("\n".join(texts) + "\n")
    torch.save([h.state_dict() for h in heads], WORK / "requests.pt")
    layout = []
    parts = []
    checks = train_support(encoder, rows, device)
    for net in heads + checks:
        layers = []
        for param in net.parameters():
            data = param.detach().cpu()
            scale = float(data.abs().amax()) / 127
            parts.append((data / scale).round().clamp(-127, 127).to(torch.int8).numpy().tobytes())
            layers.append([list(data.shape), scale])
        layout.append(layers)
    header = json.dumps(
        dict(actions=ACTIONS, heads=layout[: len(heads)], checks=layout[len(heads) :]),
        separators=(",", ":"),
    ).encode()
    payload = struct.pack("<I", len(header)) + header + b"".join(parts)
    (WORK / "requests.bin").write_bytes(payload)
    print("requests", len(payload), hashlib.sha256(payload).hexdigest())


if __name__ == "__main__":
    run()

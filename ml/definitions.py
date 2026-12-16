"""Fit reading and orientation choices using the first reader's vocabulary.

Neither task chooses sources. A decision offers initial navigation or
the reviewed plain reading of a selected record. Input features are the reader's normalised
word and n-gram counts, including casual short forms and scrambled words.
"""

import random
import torch
import torch.nn.functional as F
from first_reader import WORK, reserved, noisy, arrays
from release import normal


def exercises():
    rng = random.Random(682)
    names = [
        "a model",
        "a kernel",
        "Triton",
        "the document tool",
        "AI",
        "an assistant",
        "an agent",
        "the software",
        "a GPU",
        "a tokenizer",
        "the CV tool",
        "the local model",
        "this project",
        "a neural network",
        "a study",
        "Dax",
        "Halo",
        "Docathon",
        "KernelSmith",
        "the hackathon",
        "Inkling",
        "batching",
        "the teacher model",
        "decoding",
        "distillation",
        "Gemma",
        "a language model",
        "a transformer",
        "a database",
        "a learning rate",
        "that benchmark",
        "quantization",
        "ML",
        "NeurIPS",
        "the app",
    ]
    plain = [
        "tell me what {} means",
        "could you explain the term {}",
        "what's {}",
        "define {}",
        "what is {}",
        "whats {}",
        "wats {}",
        "what exactly is {}",
        "what does {} mean",
        "give a short intro to {}",
        "describe {} to a novice",
        "help me understand what {} is",
        "can you explain {} without the technical terms",
        "i don't know anything about {}",
        "what on earth is {}",
        "new to {}, what does it mean",
        "what is {} for",
        "i'm confused by {}",
        "{} in plain language",
        "explain {} in simple terms",
        "{} for beginners",
        "what do you mean by {}",
        "could you explain {} to a child",
    ]
    regular = [
        "what is the decrease for {}",
        "where is {}",
        "did he work on {}",
        "what is his role with {}",
        "what did he achieve on {}",
        "what were the results in {}",
        "what is the measured improvement with {}",
        "what's the speedup on {}",
        "why use {}",
        "what's the evidence for {}",
        "what does {} cost",
        "what is the exact method for {}",
        "can we verify {}",
        "show benchmarks for {}",
        "how much faster was {}",
        "what is the trade off for {}",
        "what did you build for {}",
        "what is the effect of {}",
        "what are the limits of {}",
        "how did {} work",
        "what is the source code for {}",
        "what's that result in {} worth",
    ]
    for name in names:
        for label, patterns in [(True, plain), (False, regular)]:
            for pattern in patterns:
                q = pattern.format(name)
                yield q, label
                yield noisy(q, rng), label


def train_readout(vocab, rows, seed, weight):
    # One linear classifier for each kind of navigation/reading task.
    torch.manual_seed(seed)
    device = "cuda" if torch.cuda.is_available() else "cpu"
    ids, f = arrays([q for q, _ in rows], vocab, device)
    target = torch.tensor([label for _, label in rows], dtype=torch.float, device=device)
    w = torch.zeros(len(vocab) + 1, device=device, requires_grad=True)
    bias = torch.zeros((), device=device, requires_grad=True)
    optimizer = torch.optim.AdamW([w, bias], lr=0.18, weight_decay=0.015)
    for _ in range(24):
        for idx in torch.randperm(len(rows), device=device).split(256):
            x = w[ids[idx]] * F.dropout(f[idx], p=0.12)
            y = bias + x.sum(1)
            loss = F.binary_cross_entropy_with_logits(
                y, target[idx], pos_weight=y.new_tensor(weight)
            )
            optimizer.zero_grad(set_to_none=True)
            loss.backward()
            optimizer.step()
    scale = float(w.detach().abs().max()) / 7
    quant = (w.detach() / scale).round().clamp(-7, 7).to(torch.int8)
    print("Reader task", len(rows), "questions", int(target.sum().item()), "positives")
    return [scale, bias.item()], quant.cpu().numpy().astype("i1") + 8


def fit(vocab):
    from response_mode import supervision

    torch.set_num_threads(2)
    blocked = reserved()
    samples = {q: target == "define" for q, target in supervision()}
    samples.update(exercises())
    definitions = [(q, label) for q, label in sorted(samples.items()) if normal(q) not in blocked]
    navigation = [(q, label == "start") for q, label in supervision(orientation=True)]
    questions = sorted(set(q for q, _ in definitions + navigation))
    (WORK / "definition.training.txt").write_text("\n".join(questions) + "\n")
    short, lo = train_readout(vocab, definitions, 81, 2.8)
    intro, hi = train_readout(vocab, navigation, 31, 3.5)
    return [*short, *intro], (lo | (hi << 4)).astype("u1").tobytes()

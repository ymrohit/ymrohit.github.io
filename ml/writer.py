"""Train a small conditional language model on anonymized fact structures.
The output alphabet mixes functional English tokens with pointers into evidence.
Neither the network nor its training inputs contain profile vocabulary.
"""

from pathlib import Path
from itertools import product
import json
import torch
from torch import nn
import torch.nn.functional as F

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public/v3"
FIELDS = "who action what place time using subject before after unit delta hardware condition direct tail".split()
WORDS = [
    "<start>",
    "<end>",
    ".",
    ",",
    "(",
    ")",
    "in",
    "at",
    "on",
    "using",
    "from",
    "to",
    "by",
    "rose",
    "fell",
    "He",
    "For",
    "with",
    "a",
    "gain",
    "reduction",
    "of",
    "and",
    "also",
    "During",
    "The",
]
VOCAB = WORDS + ["$" + f for f in FIELDS]
WIDTH = 64


def task(fields, delta=0, continuation=False):
    vec = [float(f in fields) for f in FIELDS] + [float(delta), float(continuation)]
    seq = []
    if "direct" in fields:
        seq = ["$direct"]
    elif "action" in fields:
        seq += ["He", "also"] if continuation else ["$who"]
        seq += ["$action", "$what"]
        if "using" in fields:
            seq += ["using", "$using"]
        if "place" in fields:
            seq += ["at", "$place"]
        if "time" in fields:
            seq += ["in", "$time"]
        seq += ["."]
    else:
        if "condition" in fields:
            seq += ["For", "$condition", ","]
        seq += [
            "$subject",
            "rose" if delta > 0 else "fell",
            "from",
            "$before",
            "to",
            "$after",
        ]
        if "unit" in fields:
            seq += ["$unit"]
        if "hardware" in fields:
            seq += ["on", "$hardware"]
        if "delta" in fields:
            seq += [",", "a", "gain" if delta > 0 else "reduction", "of", "$delta"]
        seq += ["."]
    if "tail" in fields:
        seq += ["$tail"]
    return vec, [VOCAB.index(w) for w in ["<start>"] + seq + ["<end>"]]


def dataset():
    data = [task(["direct"])]
    for loc, date, tool, cont in product(range(2), repeat=4):
        fields = ["who", "action", "what"] + [
            k for k, x in zip(("place", "time", "using"), (loc, date, tool)) if x
        ]
        data.append(task(fields, 0, cont))
    for unit, diff, hw, cond in product(range(2), repeat=4):
        fields = ["subject", "before", "after"] + [
            k
            for k, x in zip(
                ("unit", "delta", "hardware", "condition"), (unit, diff, hw, cond)
            )
            if x
        ]
        for sign in [-1, 1]:
            for value in [0.03, 0.12, 0.31, 0.5, 0.9]:
                data.append(task(fields, sign * value))
    data += [
        (v[:-3] + [1] + v[-2:], s[:-1] + [VOCAB.index("$tail"), 1]) for v, s in data[1:]
    ]
    return data


class Writer(nn.Module):
    def __init__(self):
        super().__init__()
        self.rnn = nn.GRU(len(VOCAB) + len(FIELDS) + 2, WIDTH, batch_first=True)
        self.vocab = nn.Linear(WIDTH, len(VOCAB))

    def forward(self, context, word, hidden):
        x = torch.cat([context[:, None, :].expand(-1, word.shape[1], -1), word], dim=2)
        y, h = self.rnn(x, hidden)
        return self.vocab(y), h


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True, parents=True)
    torch.manual_seed(85)
    torch.set_num_threads(2)
    model = Writer()
    opt = torch.optim.AdamW(model.parameters(), lr=0.012)
    data = dataset()
    ctx = torch.tensor([x for x, y in data])
    seq = torch.nn.utils.rnn.pad_sequence(
        [torch.tensor(y) for x, y in data], batch_first=True, padding_value=0
    )
    teacher = F.one_hot(seq[:, :-1], num_classes=len(VOCAB)).float()
    target = seq[:, 1:]
    for i in range(650):
        jitter = ctx.clone()
        jitter[:, -2] *= torch.rand(len(data)) * 0.6 + 0.7
        pred, _ = model(jitter, teacher, torch.zeros(1, len(data), WIDTH))
        loss = F.cross_entropy(pred.transpose(1, 2), target, ignore_index=0)
        opt.zero_grad()
        loss.backward()
        opt.step()
        if i % 100 == 0:
            print(i, loss.item())
    model.eval()
    with torch.no_grad():
        h = torch.zeros(1, len(data), WIDTH)
        word = teacher[:, :1]
        for step in range(target.shape[1]):
            scores, h = model(ctx, word, h)
            ids = scores[:, 0].argmax(1)
            assert ((target[:, step] == 0) | (target[:, step] == ids)).all()
            word = F.one_hot(ids[:, None], num_classes=len(VOCAB)).float()
    torch.onnx.export(
        model,
        (ctx[:1], teacher[:1, :1], torch.zeros(1, 1, WIDTH)),
        OUT / "writer.onnx",
        input_names=["context", "word", "hidden"],
        output_names=["scores", "state"],
        opset_version=17,
        dynamo=False,
    )
    (OUT / "writer.json").write_text(
        json.dumps(dict(fields=FIELDS, vocab=VOCAB, width=WIDTH), indent=2) + "\n"
    )
    print("parameters", sum(p.numel() for p in model.parameters()))

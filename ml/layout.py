"""Distil measured layout trade-offs into a small browser model.

Each example is a set of real render measurements for the same content. The
loss favours a short, readable answer, little nested scrolling, and enough
space to inspect the graph. These are explicit design choices, not user data.
"""

import argparse
import json
from pathlib import Path
import torch
from torch import nn
from measure_layout import DATA, ROOT

SPLITS = [0.39, 0.41, 0.43, 0.45, 0.47, 0.49, 0.51, 0.53]


def cost(s, width):
    # Units are CSS pixels. Preserve room for prose and put the greatest
    # cost on clipping, extra scrolling and shrinking a usable chart.
    missing_panel = max(0, min(470, width * 0.435) - s["panel"])
    missing_plot = max(0, min(420, width * 0.44) - s["bars"]) if s["bars"] else 0
    prose = width * (1 - s["ratio"])
    return (
        0.59 * s["text"]
        + 0.18 * s["graphic"]
        + 1.35 * s["below"]
        + 2.0 * s["scroll"]
        + 30 * s["clipping"]
        + 0.35 * missing_panel
        + 0.004 * missing_panel**2
        + 0.51 * missing_plot
        + 0.004 * missing_plot**2
        + 0.6 * max(0, 388 - prose)
        + 0.3 * max(0, prose - 620)
    )


def split(rows):
    train, test = [], []
    for row in rows:
        (test if row["key"] % 5 == 3 else train).append(row)
    return train, test


def baseline(row):
    # The three static splits used for the first prototype of this release.
    x = row["features"]
    if x[5] > 1:
        return 1 / 2.13
    return 1.1 / 2.1 if x[14] else 1 / 2.31


def closest(row, r):
    return min(row["samples"], key=lambda s: abs(s["ratio"] - r))


def report(rows, width):
    selected = [closest(row, float(w)) for row, w in zip(rows, width)]
    total = 0
    for row, s in zip(rows, selected):
        costs = [cost(v, row["features"][0]) for v in row["samples"]]
        total += cost(s, row["features"][0]) - min(costs)
    plots = [s["bars"] for s in selected if s["bars"]]
    return {
        "count": len(rows),
        "mean_loss_above_best": round(total / len(rows), 2),
        "below_fold_px": round(sum(s["below"] for s in selected) / len(rows), 2),
        "mean_answer_height": round(sum(s["text"] for s in selected) / len(rows), 2),
        "scrolling_panels": sum(s["scroll"] > 0 for s in selected),
        "mean_plot_width": round(sum(plots) / len(plots), 2),
        "clipped": sum(s["clipping"] > 0 for s in selected),
    }


def train(rows):
    torch.manual_seed(570)
    torch.set_num_threads(2)
    train, test = split(rows)
    data = torch.tensor([r["features"] for r in train])
    mean = data.mean(0)
    std = data.std(0).clamp(min=1.0)
    x = (data - mean) / std
    net = nn.Sequential(
        nn.Linear(x.shape[1], 24),
        nn.Tanh(),
        nn.Linear(24, 12),
        nn.Tanh(),
        nn.Linear(12, len(SPLITS)),
    )
    opt = torch.optim.AdamW(net.parameters(), lr=0.012, weight_decay=0.03)
    costs = torch.tensor(
        [[cost(closest(row, r), row["features"][0]) for r in SPLITS] for row in train]
    )
    labels = torch.softmax(-costs / 10.0, 1)
    for epoch in range(280):
        for indices in torch.randperm(len(x)).split(192):
            logits = net(x[indices])
            loss = nn.functional.cross_entropy(logits, labels[indices])
            opt.zero_grad()
            loss.backward()
            opt.step()
    with torch.inference_mode():
        now = torch.tensor([r["features"] for r in rows])
        output = torch.softmax(net((now - mean) / std), 1)
        pred = (output @ torch.tensor(SPLITS)).tolist()
    for r, share in zip(rows, pred):
        r["share"] = share

    def rounded(t):
        return (t.double() * 1e5).round().div(1e5).tolist()

    export = dict(
        mean=rounded(mean),
        std=rounded(std),
        splits=SPLITS,
        layers=[[rounded(m.weight), rounded(m.bias)] for m in net if isinstance(m, nn.Linear)],
    )
    return export, test


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, default=ROOT / ".training" / "layout.json")
    args = parser.parse_args()
    rows = json.loads(DATA.read_text())
    network, test = train(rows)
    print("Reference splits", report(test, list(map(baseline, test))))
    print("Trained, nearest sample", report(test, [r["share"] for r in test]))
    print("Cases", len(rows), "Training", len(rows) - len(test), "Validation", len(test))
    print(
        "Desktop", [(r["key"], round(r["share"], 3)) for r in rows if r["screen"][0] == 1440][:24]
    )
    text = json.dumps(network, separators=(",", ":")) + "\n"
    args.output.write_text(text)
    print(args.output, len(text), "bytes")

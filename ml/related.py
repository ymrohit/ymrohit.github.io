"""Train a small residual projection for on-device related reading and visuals.

The input and output are sentence vectors. No record IDs, topic classes, examples
or per-user observations are shipped with this network. The separate preference
vector is fitted on the device, starting from zero for each new tab.
"""

import argparse
import json
import re
from pathlib import Path

import numpy as np
import torch
from torch import nn
from torch.nn import functional as F
from dataset import CACHE, OUT, prepare, read, tokenize, table
from check import session


class Projection(nn.Module):
    def __init__(self):
        super().__init__()
        self.project = nn.Sequential(
            nn.Dropout(0.13),
            nn.Linear(384, 160),
            nn.GELU(),
            nn.Dropout(0.15),
            nn.Linear(160, 384, bias=False),
        )

    def forward(self, x):
        return F.normalize(x + self.project(x * 10) * 0.1, dim=-1)


def pool(ids, hidden):
    return F.normalize((hidden * (ids > 0).unsqueeze(-1)).sum(1), dim=-1)


def encode(texts):
    vocab = table()
    enc = session(OUT / "encoder.onnx")
    tokens = tokenize(
        [" ".join(re.findall(r"[a-z0-9]+|[^\sa-z0-9]", t.lower())) for t in texts], 80
    )
    cols = []
    for row in tokens:
        z = row[None, : np.count_nonzero(row)]
        h = enc.run(None, dict(words=vocab[z], mask=(z > 0).astype("f")))[0]
        cols.append(h.sum(1))
    return F.normalize(torch.from_numpy(np.concatenate(cols)), dim=-1)


def measure(net, docs):
    keys = [d["id"] for d in docs]
    cases = []
    for name in (
        "tests/visitor.txt",
        "tests/unseen.txt",
        "tests/conversation.txt",
        "ml/dev.txt",
        "ml/evaluation.txt",
    ):
        cases += [
            row.split("|")
            for row in Path(name).read_text().splitlines()
            if len(row.split("|")) == 2 and row.split("|")[0] in keys
        ]
    records = encode([d["title"].replace(" · CV", "") + ". " + d["text"] for d in docs])
    questions = encode([q for _, q in cases])
    gold = torch.tensor([keys.index(k) for k, _ in cases])
    scores = {}
    for label, projection in (("frozen", nn.Identity()), ("adapted", net)):
        order = (projection(questions) @ projection(records).T).argsort(1, descending=True)
        scores[label] = [int((order[:, :k] == gold[:, None]).any(1).sum()) for k in (1, 3)]
    print("Development single-source retrieval", len(cases), scores)
    return {"count": len(cases), "top1_and_top3": scores}


def main(seed):
    torch.manual_seed(seed)
    torch.set_num_threads(5)
    q, qh, d, dh, n, history, targets = prepare()
    keep = (history.sum(1) == 0) & (targets.sum(1) > 0)
    queries = torch.cat([pool(x, h) for x, h in zip(q.split(512), qh.split(512))])[keep]
    records = pool(d, dh)
    labels = F.normalize(targets[keep], p=1, dim=1)
    del qh, dh
    net = Projection()
    opt = torch.optim.AdamW(net.parameters(), lr=0.0018, weight_decay=0.08)
    for epoch in range(15):
        net.train()
        for idx in torch.randperm(len(labels)).split(192):
            docs = net(records)
            scores = 19 * (net(queries[idx]) @ docs.T)
            # Keep the original semantic space useful on new projects.
            loss = (
                F.cross_entropy(scores, labels[idx]) + 0.48 * (1 - (docs * records).sum(1)).mean()
            )
            opt.zero_grad(set_to_none=True)
            loss.backward()
            opt.step()
        if epoch % 5 == 4:
            print(epoch, loss.item(), flush=True)
    net.eval()
    with torch.inference_mode():
        report = measure(net, read()[0])
    torch.save(net.state_dict(), CACHE / "related.pt")
    name = CACHE / "related.onnx"
    torch.onnx.export(
        net,
        records[:2],
        name,
        dynamo=False,
        opset_version=17,
        input_names=["vectors"],
        output_names=["projected"],
        dynamic_axes={"vectors": {0: "items"}, "projected": {0: "items"}},
    )
    report.update(
        seed=seed, training_pairs=len(queries), parameters=sum(p.numel() for p in net.parameters())
    )
    (CACHE / "related.json").write_text(json.dumps(report, indent=2) + "\n")
    a = session(name).run(None, {"vectors": records.numpy()})[0]
    np.testing.assert_allclose(a, net(records).detach().numpy(), rtol=1e-4, atol=2e-6)
    print(name, name.stat().st_size, "bytes")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--seed", type=int, default=194)
    main(p.parse_args().seed)

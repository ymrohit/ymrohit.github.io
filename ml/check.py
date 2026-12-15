"""Inspect the actual exported graphs. This set is for development."""

import re
import sys
import onnxruntime as ort
import numpy as np
from dataset import prepare, table, read, OUT, tokenize


def session(path):
    so = ort.SessionOptions()
    so.intra_op_num_threads = 4
    return ort.InferenceSession(str(path), so, providers=["CPUExecutionProvider"])


def main():
    import pathlib

    cases = [l.split("|") for l in pathlib.Path(sys.argv[1]).read_text().splitlines() if l.strip()]
    docs, _ = read()
    ids = [d["id"] for d in docs] + ["-"]
    q, qh, d, dh, n, _, _ = prepare()
    nets = [session(p) for p in sys.argv[2:]]
    enc = session(OUT / "encoder.onnx")
    words = table()
    stats = [[] for _ in nets]
    questions = [" ".join(re.findall(r"[a-z0-9]+|[^\sa-z0-9]", c[1].lower())) for c in cases]
    tok = tokenize(questions, 98)
    for j, (goal, text, *prior) in enumerate(cases):
        z = tok[j : j + 1]
        length = (z != 0).sum()
        h = enc.run(
            None,
            dict(words=words[z[:, :length]], mask=(z[:, :length] != 0).astype("f")),
        )[0]
        z = z[:, :length]
        query = h
        previous = {key: i + 1 for i, key in enumerate(" ".join(prior).split())}
        hist = np.array([[previous.get(k, 0) for k in ids[:-1]]], dtype="f")
        for k, net in enumerate(nets):
            logits, steps = net.run(
                None,
                dict(q=z, qh=query, d=d.numpy(), dh=dh.numpy(), n=n.numpy(), prior=hist),
            )
            pred = []
            for l in logits[0]:
                if l.argmax() == len(docs):
                    break
                pred.append(ids[l.argmax()])
            predicted = set(pred or ["-"])
            good = set(goal.split()) == predicted
            stats[k].append(good)
            if k == 0:
                gap = logits[0, 0, :-1].max() - logits[0, 0, -1]
                print(
                    "%2s %s %-31s %5.1f"
                    % (j + 1, "+" if good else "!", ",".join(pred or ["-"]), gap),
                    text[:75],
                )
    print("exact", [sum(x) for x in stats], "/", len(cases))


if __name__ == "__main__":
    main()

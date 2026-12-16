"""A sparse softmax readout for high-confidence references to the last answer.

Train with counterexamples including new topics, older references and requests
outside the portfolio. The browser receives a small set of subword coefficients.
There are no stored questions, topic IDs or lookup rules.
"""

import torch
import torch.nn.functional as F

from first_reader import WORK, arrays
from response_mode import supervision
from answerability import support_examples

READINGS = ["plain", "why", "proof", "example", "method"]


def fit(vocab):
    torch.manual_seed(192)
    rows = supervision(orientation=True)
    examples = {q: 0 for q, _ in support_examples(rows)}
    examples.update({q: READINGS.index(task) + 1 if task in READINGS else 0 for q, task in rows})
    qs = sorted(examples)
    (WORK / "reference.training.txt").write_text("\n".join(qs) + "\n")
    device = "cuda" if torch.cuda.is_available() else "cpu"
    ids, f = arrays(qs, vocab, device)
    y = torch.tensor([examples[q] for q in qs], device=device)
    n = len(vocab) + 1
    # One row per subword. Train, prune by learned coefficient magnitude
    # and frequency, then refit the retained terms before quantisation.
    w = torch.zeros(n, len(READINGS) + 1, device=device, requires_grad=True)
    bias = torch.zeros(w.shape[1], device=device, requires_grad=True)
    ratio = (len(y) / y.bincount().float()).pow(0.28)
    mask = torch.ones(n, 1, device=device)
    frequency = ids.flatten().bincount(minlength=n).float()

    def train(rate, steps):
        opt = torch.optim.AdamW([w, bias], lr=rate, weight_decay=0.014)
        for _ in range(steps):
            for ix in torch.randperm(len(y), device=device).split(256):
                val = F.embedding_bag(
                    ids[ix].long(),
                    w * mask,
                    mode="sum",
                    per_sample_weights=F.dropout(f[ix], p=0.09),
                )
                loss = F.cross_entropy(val + bias, y[ix], weight=ratio)
                opt.zero_grad(set_to_none=True)
                loss.backward()
                opt.step()

    train(0.15, 14)
    with torch.no_grad():
        spread = w.std(1) * frequency.clamp(1, 500).pow(0.18)
        keep = spread.topk(1040).indices.sort().values
        mask.zero_()
        mask[keep] = 1
    train(0.067, 16)
    with torch.no_grad():
        # Only differences from the background logit affect softmax.
        delta = w[keep, 1:] - w[keep, :1]
        scale = delta.abs().amax(0) / 127
        quant = (delta / scale).round().clamp(-127, 127).to(torch.int8)
        header = dict(
            labels=READINGS, n=len(keep), scale=scale.tolist(), bias=(bias[1:] - bias[0]).tolist()
        )
        print("Context readout", len(y), "questions", y.bincount().tolist())
        codes = keep.cpu().numpy().astype("<u2").tobytes() + quant.cpu().numpy().tobytes()
        return header, codes

"""Fit or export the multi-turn model. The browser only receives a quantised graph."""

import argparse
import hashlib
import json
import time
import random
import math

import torch
import numpy as np
from torch import nn
from torch.nn import functional as F
from discussion_data import prepare
from dialogue_encoding import WORK, WINDOW, SLOTS, document
from dialogue import Conversation
from ensemble import pack
from check import session


def arrays(
    seed,
    extended,
    joint,
    robust,
    open_world,
    breadth,
    natural,
    clean,
    interview,
    resolve_sets,
    indexes,
    visitor=False,
):
    cases, docs, emb = prepare(
        seed,
        extended,
        joint,
        robust,
        open_world,
        breadth,
        natural,
        clean,
        interview,
        resolve_sets,
        indexes,
        visitor,
    )
    text = sorted({q for q, t, h in cases} | {p for q, t, h in cases for p, ids in h} | {""})
    vocab = {q: i for i, q in enumerate(text)}
    roster = {d["id"]: i for i, d in enumerate(docs)}
    n, s = len(cases), len(docs)
    inputs = np.zeros((n, WINDOW + 1), dtype=np.int64)
    ids = np.full((n, WINDOW, SLOTS), s, dtype=np.int64)
    turns = np.zeros((n, WINDOW), dtype="f")
    targets = np.zeros((n, s), dtype="f")
    reader = np.zeros(n, dtype="f")
    for i, (q, t, h) in enumerate(cases):
        inputs[i, 0] = vocab[q]
        for j, (p, hits) in enumerate(reversed(h)):
            inputs[i, j + 1] = vocab[p]
            turns[i, j] = 1
            for k, idx in enumerate(hits):
                ids[i, j, k] = roster[idx]
        if t[:1] == ("=",):
            reader[i] = 1
            t = t[1:]
        if t != ("-",):
            for key in t:
                targets[i, roster[key]] = 1
    vectors = emb.matrix(text)
    records = emb.matrix([document(d) for d in docs])
    return [
        torch.from_numpy(a).cuda() for a in (inputs, ids, turns, targets, reader, vectors, records)
    ]


class Stack(nn.Module):
    def __init__(self, models):
        super().__init__()
        self.models = nn.ModuleList(models)

    def forward(self, q, d, h, p, t):
        outputs = [member(q, d, h, p, t) for member in self.models]
        a, b = zip(*outputs)
        return torch.stack(a).mean(0), torch.stack(b).mean(0)


def trained(name):
    data = torch.load(WORK / (name + ".pt"), map_location="cpu", weights_only=True)
    net = Conversation(**data["config"])
    net.load_state_dict(data["state"])
    return net.eval(), data


def export(names, file, refinement_at=0):
    members = []
    info = []
    for name in names:
        model, data = trained(name)
        members.append(model)
        info.append(
            {
                key: data[key]
                for key in ("config", "params", "rows", "args", "initial")
                if data.get(key) is not None
            }
        )
    class CheckedStack(nn.Module):
        """Keep independent scores for the initial reader and its refinement."""
        def __init__(self):
            super().__init__()
            self.first = Stack(members[:refinement_at])
            self.review = Stack(members[refinement_at:])

        def forward(self, q, d, h, p, t):
            return (*self.first(q,d,h,p,t), *self.review(q,d,h,p,t))

    assert 0 <= refinement_at < len(members)
    net = (CheckedStack() if refinement_at else Stack(members)).cpu().eval()

    def sample(s):
        return (
            torch.randn(1, 384) * 0.05,
            torch.randn(s, 384) * 0.05,
            torch.randn(1, WINDOW, 384) * 0.05,
            F.one_hot(torch.randint(s, (1, WINDOW, SLOTS)), s).float(),
            torch.ones(1, WINDOW),
        )

    inputs = sample(87)
    keys = ["query", "records", "questions", "history", "turns"]
    outputs = ["ranking", "choice"] + (["revision", "proposal"] if refinement_at else [])
    torch.onnx.export(
        net,
        inputs,
        file,
        dynamo=False,
        opset_version=17,
        input_names=keys,
        output_names=outputs,
        dynamic_axes={
            "records": {0: "sources"},
            "history": {3: "sources"},
            "ranking": {1: "sources"},
            **({"revision": {1: "sources"}} if refinement_at else {}),
        },
    )
    pack(file, linear_only=True)
    rt = session(file)
    for s in [27, 87, 100, 108, 118]:
        inputs = sample(s)
        generated = rt.run(None, {k: x.numpy() for k, x in zip(keys, inputs)})
        assert len(generated) == len(outputs)
        for a,b in zip(generated[::2],generated[1::2]):
            assert a.shape == (1,s) and b.shape == (1,5)
            assert np.isfinite(a).all() and np.isfinite(b).all()
    # Verify relative addressing after export, including non-empty histories
    # of every length. This test is independent of the training loss.
    with torch.inference_mode():
        ids = torch.arange(WINDOW)
        q, d, h, p, t = sample(87)
        q = F.normalize(q)
        d = F.normalize(d)
        h = F.normalize(h, dim=2)
        for n in range(WINDOW + 1):
            t = (ids < n)[None].float()
            inputs = (q, d, h, p * t[:, :, None, None], t)
            expected = net(*inputs)
            generated = rt.run(None, {k: x.numpy() for k, x in zip(keys, inputs)})
            for label,actual,wanted in zip(outputs,generated,expected):
                if np.max(abs(actual - wanted.numpy())) > 2:
                    raise ValueError(f"Excessive {label} drift after compression at {n} turns")
    details = dict(
        members=info,
        **({"refinement_at":refinement_at} if refinement_at else {}),
        sha256=hashlib.sha256(file.read_bytes()).hexdigest(),
        bytes=file.stat().st_size,
        window=WINDOW,
    )
    file.with_suffix(".json").write_text(json.dumps(details, indent=2) + "\n")
    print(file, file.stat().st_size)


def run(a):
    random.seed(a.seed)
    torch.manual_seed(a.seed)
    torch.set_num_threads(4)
    torch.backends.cuda.matmul.allow_tf32 = True
    if a.combine:
        export(a.combine, WORK / (a.name + ".onnx"),a.refinement_at)
        return
    data = arrays(
        a.dialogues,
        a.extended,
        a.joint,
        a.robust,
        a.open_world,
        a.breadth,
        a.natural,
        a.clean,
        a.interview,
        a.resolve_sets,
        a.indexes,
        a.visitor,
    )
    inputs, ids, turns, targets, reader, emb, docs = data
    if a.open_world:
        from unknowns import Additions

        additions = Additions(a.dialogues, a.clean)
    n, s = targets.shape
    config = dict(width=a.width, depth=a.depth, drop=a.drop, heads=a.heads)
    net = Conversation(**config).cuda()
    initial = None
    if a.initial:
        # Retain the complete earlier supervision in the new curriculum.
        # Only the final weights are exported, never a second model copy.
        assert a.name != a.initial
        previous, checkpoint = trained(a.initial)
        assert checkpoint["config"] == config and not checkpoint.get("initial")
        net.load_state_dict(previous.state_dict())
        initial = {k: checkpoint[k] for k in ("config", "params", "rows", "args")}
    params = sum(p.numel() for p in net.parameters())
    print(n, "examples", s, "records", params, "trained parameters")
    opt = torch.optim.AdamW(net.parameters(), lr=a.lr, weight_decay=0.04, fused=True)
    scheduler = torch.optim.lr_scheduler.OneCycleLR(
        opt, a.lr, epochs=a.epochs, steps_per_epoch=math.ceil(n / a.batch), pct_start=0.09
    )
    t = time.time()
    for epoch in range(a.epochs):
        net.train()
        metrics = []
        for j in torch.randperm(n, device="cuda").split(a.batch):
            text = emb[inputs[j]]
            q = text[:, 0]
            context = text[:, 1:]
            live = (torch.rand_like(targets[j]) > 0.025).float()
            goal = targets[j]
            defer = reader[j]
            batch_docs = docs
            if a.open_world:
                batch_docs, q, live, goal, defer = additions.mix(docs, q, live, goal, defer)
            # s is the padding index. Synthetic documents follow the original
            # records and must never match a padded history pointer.
            slots = ids[j, :, :, None]
            hist = (
                (slots != s) & (slots == torch.arange(batch_docs.shape[0], device="cuda"))
            ).float()
            # Sometimes deliberately remove every requested source.
            live = live * (1 - (torch.rand_like(goal[:, :1]) < 0.032).float() * goal)
            goal = goal * live
            number = goal.sum(1).long()
            decision = torch.where(defer > 0, 0, 1 + number)
            # A visitor may arrive with a partial or cleared history.
            context = context * (torch.rand_like(context[:, :, :1]) > 0.17)
            scores, choice = net(q, batch_docs, context, hist, turns[j], live)
            target = goal / number[:, None].clamp(min=1)
            classify = F.cross_entropy(choice, decision)
            value = F.cross_entropy(scores, target, reduction="none")
            # Also separate all supporting rows from distractors, regardless of set size.
            binary = F.binary_cross_entropy_with_logits(
                scores, goal, pos_weight=goal.new_tensor(14.0), reduction="none"
            ).mean(1)
            # Also learn to rank the records supporting a deferred question.
            # The token-level reader remains responsible for its final answer.
            weight = (1 - 0.48 * defer) if a.joint else (defer == 0)
            select = (value + binary * 2.0) * weight
            loss = classify + select.mean() * 1.45
            opt.zero_grad(set_to_none=True)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(net.parameters(), 1.0)
            opt.step()
            scheduler.step()
            with torch.no_grad():
                hits = (
                    goal.gather(1, scores.topk(SLOTS).indices)
                    * (torch.arange(SLOTS, device="cuda") < number[:, None])
                ).sum(1)
                acc = ((decision == choice.argmax(1)) & (hits == number)).float()
                metrics.append(torch.stack([loss.detach(), classify.detach(), acc.mean()]))
        print(
            epoch + 1,
            *(round(x, 4) for x in torch.stack(metrics).mean(0).tolist()),
            round(time.time() - t, 1),
            "seconds",
            flush=True,
        )
        if (epoch + 1) % 5 == 0 or epoch + 1 == a.epochs:
            torch.save(
                dict(
                    state=net.state_dict(),
                    params=params,
                    rows=n,
                    args=vars(a),
                    config=config,
                    initial=initial,
                ),
                WORK / (a.name + ".pt"),
            )
    export([a.name], WORK / (a.name + ".onnx"))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("name")
    parser.add_argument("--breadth", action="store_true")
    parser.add_argument("--natural", action="store_true")
    parser.add_argument("--clean", action="store_true")
    parser.add_argument("--interview", action="store_true")
    parser.add_argument("--resolve-sets", action="store_true")
    parser.add_argument("--indexes", action="store_true")
    parser.add_argument("--visitor", action="store_true")
    parser.add_argument("--initial", help="Existing checkpoint to continue on the extended data")
    parser.add_argument("--open-world", action="store_true")
    parser.add_argument("--robust", action="store_true")
    parser.add_argument("--joint", action="store_true")
    parser.add_argument("--extended", action="store_true")
    parser.add_argument("--combine", nargs="+")
    parser.add_argument("--refinement-at",type=int,default=0)
    parser.add_argument("--seed", type=int, default=491)
    parser.add_argument("--dialogues", type=int, default=219)
    parser.add_argument("--width", type=int, default=96)
    parser.add_argument("--depth", type=int, default=1)
    parser.add_argument("--heads", type=int, default=6)
    parser.add_argument("--drop", type=float, default=0.14)
    parser.add_argument("--epochs", type=int, default=20)
    parser.add_argument("--batch", type=int, default=192)
    parser.add_argument("--lr", type=float, default=0.0017)
    run(parser.parse_args())

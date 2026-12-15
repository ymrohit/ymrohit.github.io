"""Recreate the selected release from checked-in supervision.

Run from the repository root. The encoder, writer and public text snapshot have
their own exporters. Candidate planner and relatedness graphs stay in .training.
"""

import argparse
from functools import lru_cache
import json
from pathlib import Path
import re
import subprocess
import sys

import torch
from continuations import expand, fragments, varied as vary
from dataset import CACHE, examples, read
from model import Reasoner
from screens import extend


MANIFEST = Path("ml/interview-models.json")
SWITCHES = (
    "standard",
    "contextual",
    "projected",
    "screening",
    "strict",
    "ordered",
    "short",
    "varied",
    "lexical_dropout",
    "dialogue",
    "counted",
    "untied",
)
PARAMS = ("name", "seed", "width", "epochs", "depth")


@lru_cache
def questions(
    standard=False,
    screening=False,
    strict=False,
    ordered=False,
    short=False,
    varied=False,
    dialogue=False,
):
    keys = [r["id"] for r in read()[0]]
    rows = examples(balanced=not standard)
    if screening or strict:
        rows = extend(rows, strict)
    if ordered:
        rows = expand(rows, keys)
    if short:
        rows = fragments(rows, keys)
    if varied:
        rows = vary(rows, keys)
    if dialogue:
        from continuations import dialogue as frame

        rows = frame(rows, keys)
    return rows


def supervision(member):
    flags = member["switches"]
    return questions(
        *(
            name in flags
            for name in (
                "standard",
                "screening",
                "strict",
                "ordered",
                "short",
                "varied",
                "dialogue",
            )
        )
    )


def normal(text):
    return re.sub("[^a-z0-9]", "", text.lower())


def audit(release):
    suite = [
        line
        for suite in ["tests/recruiters.txt", "tests/field.txt"]
        for line in Path(suite).read_text().splitlines()
    ]
    reserved = {normal(row.split("|")[1]) for row in suite}
    keys = {r["id"] for r in read()[0]}
    seen = {normal(q) for q, _, _ in questions()}  # includes the projection's training data
    for member in release["planners"]:
        rows = supervision(member)
        assert len(rows) == member["rows"], member["name"]
        for q, targets, history in rows:
            assert len(targets.split()) <= 3 and len(history.split()) <= 3
            assert set((targets + " " + history).split()) <= keys
            seen.add(normal(q))
    assert not reserved.intersection(seen), "A reserved question also appears in training"
    print(
        len(release["planners"]),
        "planners,",
        len(seen),
        "normalised training prompts, no exact matches in",
        len(suite),
        "reserved cases",
    )


def describe(names):
    members = []
    for name in names:
        checkpoint = torch.load(CACHE / (name + ".pt"), map_location="cpu", weights_only=True)
        cfg = checkpoint["args"]
        assert cfg["name"] == name
        entry = {k: cfg[k] for k in PARAMS}
        entry["switches"] = [k for k in SWITCHES if cfg.get(k, False)]
        entry["rows"] = len(supervision(entry))
        net = Reasoner(
            cfg["depth"],
            not cfg["untied"],
            cfg["width"],
            cfg.get("contextual", False),
            cfg.get("projected", False),
            cfg.get("ordered", False),
        )
        net.load_state_dict(checkpoint["weights"])
        entry["trainable"] = sum(p.numel() for p in net.parameters() if p.requires_grad)
        members.append(entry)
    return {"planners": members, "projection": json.loads((CACHE / "related.json").read_text())}


def run(script, *args):
    subprocess.run([sys.executable, "ml/" + script + ".py", *map(str, args)], check=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--manifest", type=Path, default=MANIFEST)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--record", nargs="+", help="Record the configuration from named checkpoints")
    mode.add_argument("--retrain", action="store_true")
    args = parser.parse_args()
    manifest = describe(args.record) if args.record else json.loads(args.manifest.read_text())
    audit(manifest)
    if args.record:
        args.manifest.write_text(json.dumps(manifest, indent=2) + "\n")
    if args.retrain:
        CACHE.mkdir(exist_ok=True)
        run("related", "--seed", manifest["projection"]["seed"])
        for entry in manifest["planners"]:
            options = [v for key in PARAMS for v in ("--" + key, entry[key])]
            run("train", *options, *["--" + k for k in entry["switches"]])
        run("ensemble", *[m["name"] for m in manifest["planners"]], "--output", "interview")

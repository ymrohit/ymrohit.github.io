"""Check the released conversation graph and recreate it without network access.

Use the project root. With --retrain, train all members with the recorded
arguments. With --repack, use the checkpoints already under .training/.
No command changes what ships to a browser.
"""

import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys

from discussion_data import curriculum
from dialogue_encoding import WINDOW, SLOTS, WORK
from release import normal, questions, supervision


def reserved_prompts():
    blocked = set()
    for name in ("field", "recruiters", "discussions", "visits", "sessions"):
        for line in Path("tests", name + ".txt").read_text().splitlines():
            if line:
                blocked.add(normal(line.split("|")[1]))
    return blocked


def stages(manifest):
    """Include the earlier weights in both the training audit and retraining."""
    known = {}
    for member in manifest["members"]:
        initial = member.get("initial")
        if initial:
            assert member["args"]["initial"] == initial["args"]["name"]
            assert member["config"] == initial["config"]
        else:
            assert not member["args"].get("initial")
        for stage in [initial, member] if initial else [member]:
            key = stage["args"]["name"]
            if key in known:
                assert stage == known[key]
                continue
            known[key] = stage
            yield stage


def audit(manifest, graph):
    assert manifest["window"] == WINDOW
    assert hashlib.sha256(graph.read_bytes()).hexdigest() == manifest["sha256"]
    assert graph.stat().st_size == manifest["bytes"]
    docs = json.loads(Path("public/v3/evidence.json").read_text())
    known = {d["id"] for d in docs}
    assert len(known) == len(docs)
    reserved = reserved_prompts()
    baseline = json.loads(Path("ml/interview-models.json").read_text())
    old = {normal(q) for q, *_ in questions()}
    for m in baseline["planners"]:
        old.update(normal(q) for q, *_ in supervision(m))
    print(
        len(old),
        "older planner and relatedness prompts,",
        len(old & reserved),
        "exact matches with reserved sets",
    )
    assert not reserved & old
    seen = set()
    for member in stages(manifest):
        config = member["args"]
        rows = curriculum(
            config["dialogues"],
            config["extended"],
            config["joint"],
            config["robust"],
            config["open_world"],
            config.get("breadth", False),
            config.get("natural", False),
            config.get("clean", False),
            config.get("interview", False),
            config.get("resolve_sets", False),
            config.get("indexes", False),
            config.get("visitor", False),
        )
        assert len(rows) == member["rows"]
        if config["open_world"]:
            from unknowns import examples

            _, synthetic = examples(config["dialogues"], config.get("clean", False))
            seen.update(normal(q) for q in synthetic)
        for q, targets, h in rows:
            seen.add(normal(q))
            assert len(h) <= WINDOW
            if targets[:1] == ("=",):
                targets = targets[1:]
            assert targets == ("-",) or (len(targets) <= SLOTS and set(targets) <= known)
            for prior, selection in h:
                if prior:
                    seen.add(normal(prior))
                assert len(selection) <= SLOTS and set(selection) <= known
        curriculum.cache_clear()
    print(
        len(seen), "conversation prompts,", len(seen & reserved), "exact matches with reserved sets"
    )
    assert not reserved & seen
    return seen


def replay(manifest, retrain):
    names = [member["args"]["name"] for member in manifest["members"]]
    for member in stages(manifest):
        args = dict(member["args"])
        name = args.pop("name")
        if not retrain:
            continue
        command = [sys.executable, "ml/train_discussion.py", name]
        for flag, val in args.items():
            if val is None or val is False:
                continue
            command.append("--" + flag.replace("_", "-"))
            if val is not True:
                command.append(str(val))
        subprocess.run(command, check=True)
    subprocess.run(
        [sys.executable, "ml/train_discussion.py", "replay", "--refinement-at",
         str(manifest.get("refinement_at",0)), "--combine", *names], check=True
    )
    artifact = WORK / "replay.onnx"
    same = hashlib.sha256(artifact.read_bytes()).hexdigest() == manifest["sha256"]
    print(
        artifact,
        "identical to release" if same else "differs from release, repeat the browser evaluation",
    )
    if not retrain:
        assert same, "Packing the saved checkpoints should reproduce the release graph"


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--manifest", type=Path, default=Path("ml/dialogue-models.json"))
    parser.add_argument("--graph", type=Path, default=Path("public/v3/dialogue.onnx"))
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--retrain", action="store_true")
    mode.add_argument("--repack", action="store_true")
    args = parser.parse_args()
    manifest = json.loads(args.manifest.read_text())
    audit(manifest, args.graph)
    if args.retrain or args.repack:
        replay(manifest, args.retrain)

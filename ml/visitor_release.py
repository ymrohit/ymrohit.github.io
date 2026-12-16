"""Reproduce the browser's two compact readers and task classifier.

Run from the repository root. Nothing under public/ is written. --repack
needs the original trainer checkpoints. --retrain makes its own instead.
A fresh training run on different hardware can give different weights.
"""

import argparse
from hashlib import sha256
import os
from pathlib import Path
import subprocess
import sys

from first_reader import reserved, WORK
from release import normal

SEEDS = (92, 811, 314)
STAGES = [
    ("bridge", "first.bin", 29, [], ["--definitions", "--boundaries", "--reference"]),
    ("topics", "letters.bin", 30, ["--robust", "--readers"], []),
]


def run(script, *args):
    env = {**os.environ, "OMP_NUM_THREADS": "2", "OPENBLAS_NUM_THREADS": "1"}
    subprocess.run([sys.executable, "ml/" + script + ".py", *args], env=env, check=True)


def check_output(candidate, destination, strict):
    data = candidate.read_bytes()
    matches = data == Path("public/v3", destination).read_bytes()
    print(
        destination,
        len(data),
        sha256(data).hexdigest(),
        "identical to release" if matches else "candidate differs",
    )
    if strict:
        assert matches, destination


def replay(retrain):
    names = []
    for stage, destination, epochs, flags, packing in STAGES:
        members = []
        for seed in SEEDS:
            tag = ("verify-" if retrain else "") + stage + str(seed)
            if retrain:
                run(
                    "first_reader",
                    "--coverage",
                    "--ordered",
                    "--scope",
                    *flags,
                    "--name",
                    tag,
                    "--seed",
                    str(seed),
                    "--epochs",
                    str(epochs),
                )
            members.append(tag)
        names.extend(members)
        run("pack_first", *packing, "verify-" + stage, *members)
        check_output(WORK / ("verify-" + stage + ".bin"), destination, not retrain)
    run("response_mode")
    check_output(WORK / "requests.bin", "requests.bin", not retrain)
    names += ["scope", "requests", "definition", "boundaries", "reference"]
    exclude = reserved()
    seen = set()
    for tag in names:
        prompts = (WORK / (tag + ".training.txt")).read_text().splitlines()
        seen.update(normal(q) for q in prompts)
    overlap = exclude & seen
    print(
        len(seen), "normalised practice questions,", len(overlap), "exact matches with test files"
    )
    assert not overlap


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    choice = parser.add_mutually_exclusive_group(required=True)
    choice.add_argument("--retrain", action="store_true")
    choice.add_argument("--repack", action="store_true")
    replay(parser.parse_args().retrain)

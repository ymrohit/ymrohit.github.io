"""Blockwise int4 subword tables and int8 projections for CPU-only browser inference."""

import json
from pathlib import Path
import struct

import numpy as np
import torch

from first_reader import ACTIONS, WORK


def pack(names, path, definitions=False, boundaries=False, reference=False):
    layout, chunks, dictionaries = [], [], []
    for name in names:
        checkpoint = torch.load(WORK / (name + ".pt"), map_location="cpu", weights_only=True)
        dictionaries.append(checkpoint["vocab"])
    vocab = dictionaries[0]
    robust = checkpoint.get("robust", False)
    for name, table in zip(names, dictionaries):
        checkpoint = torch.load(WORK / (name + ".pt"), map_location="cpu", weights_only=True)
        model = []
        for key, val in checkpoint["params"].items():
            array = val.numpy()
            if key == "table.weight":
                # One scale byte shared by the signed nibbles for a subword.
                assert len(set(table).symmetric_difference(vocab)) < len(vocab) * 0.02
                array = array[[0] + [table.get(t, 0) for t in vocab]]
                limits = np.abs(array).max(axis=1, keepdims=True)
                scale = limits.max().item() / (7 * 255)
                codes = np.clip(np.ceil(limits / (7 * scale)), 1, 255).astype("u1")
                q = np.clip(np.rint(array / (codes * scale)) + 8, 1, 15).astype("u1")
                chunks.extend([codes.tobytes(), (q[:, ::2] | (q[:, 1::2] << 4)).tobytes()])
            else:
                scale = float(np.max(np.abs(array))) / 127
                q = np.clip(np.rint(array / max(scale, 1e-10)), -127, 127).astype("i1")
                chunks.append(q.tobytes())
            model.append([key, list(array.shape), scale])
        layout.append(model)
    header = dict(terms=list(vocab), models=layout, actions=ACTIONS)
    if robust:
        header["robust"] = True
    if definitions:
        from definitions import fit

        assert not robust
        header["definition"], weights = fit(vocab)
        chunks.append(weights)
    if boundaries:
        from boundaries import fit

        assert not robust and all(" " not in t for t in vocab)
        header["terms"] = " ".join(vocab)
        header["boundary"], weights = fit()
        chunks.append(weights)
    if reference:
        from reference import fit

        assert definitions and boundaries
        header["reference"], weights = fit(vocab)
        chunks.append(weights)
    header = json.dumps(header, separators=(",", ":")).encode()
    path.write_bytes(struct.pack("<I", len(header)) + header + b"".join(chunks))
    print(path, path.stat().st_size)
    if not robust:
        assert path.stat().st_size + Path("public/first-reader.js").stat().st_size <= 750_000


if __name__ == "__main__":
    import argparse

    cli = argparse.ArgumentParser()
    cli.add_argument("--definitions", action="store_true")
    cli.add_argument("--boundaries", action="store_true")
    cli.add_argument("--reference", action="store_true")
    cli.add_argument("output")
    cli.add_argument("members", nargs="+")
    args = cli.parse_args()
    pack(
        args.members,
        WORK / (args.output + ".bin"),
        args.definitions,
        args.boundaries,
        args.reference,
    )

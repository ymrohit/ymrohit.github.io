"""Rebuild the five public hackathon plots. No logs or private data are used."""

import argparse
import csv
import hashlib
import json
import math
from pathlib import Path
from urllib.request import urlopen

PUBLIC = "https://huggingface.co/spaces/Neurips-2026-MLIntern-Repro/neurips26-repro-"
# Public Space revisions and exact result checksums.
PINS = {
    "razer": (
        "1c6b55143ff6c8e85cbdc55779c1c86684745ed6",
        {"report.json": "c77eab55e57b8d8a6ed8fdd4732b7f5fccac73fff3bfbd1edc94ecd98c90b0e4"},
    ),
    "sharpness": (
        "1eeca9233b126d852b48b1463ea229a491e602b9",
        {
            "report.json": "cdf2094aa015def14428031195eefcce918e3a19714b91c341a35e80849ce648",
            "curves.csv": "d87319ef6502b00b454632f01285f08a6b29c7df6fe3932a05efff1622f4a0b8",
        },
    ),
    "bandits": (
        "a39af8aa6a1e74d0b7ce7c5a5bd07f8668856977",
        {"report.json": "2fbbb515e9158aec30485b941cd35928549fdae72c68a91267b5f91a0fc0a7e6"},
    ),
    "orca": (
        "2247146b5b38f1a1844943feeb0003cf7e4aac15",
        {"report.json": "f93da740c3bd731af4ed2bd36e51baebd47f5b024b68dec44603119c57686f3d"},
    ),
    "exploring-starts": (
        "cf1f3c1e301ce21313ed81d776a88463bd3b3723",
        {
            "report.json": "0cb742b207db590146d37bbe0bbe011c7f2a896463d6e68391e98553272c8fee",
            "verification.json": "a7654fec19eeb50e9d8dc44a896bc772fa5d5265934d4a6cd1eea812f77b9cb1",
            "witness.json": "c207bd659b698e09f445e294d655e89e41931c920fc13caa2a06e1956a6f4022",
        },
    ),
}


def extract(directory=None):
    def source(slug, name="report.json"):
        revision, digests = PINS[slug]
        if directory:
            raw = (directory / (slug + "-" + name)).read_bytes()
        else:
            with urlopen(
                f"{PUBLIC}{slug}/resolve/{revision}/results/{name}", timeout=60
            ) as response:
                raw = response.read()
        if hashlib.sha256(raw).hexdigest() != digests[name]:
            raise ValueError(f"Unexpected file for {slug} / {name}")
        if name.endswith(".csv"):
            return csv.DictReader(raw.decode().splitlines())
        return json.loads(raw)

    # Keep the comparison sets distinct. Each measurement belongs to one
    # corpus, setting, learning rate or data set.
    quant = {}
    for setup, fmt, paper, measured, gap in source("razer")["rows"]:
        assert abs(measured - paper - gap) < 1e-8
        quant.setdefault(setup, []).append([fmt, paper, measured])
    assert len(quant) == 4
    for group in quant.values():
        assert [row[0] for row in group] == ["Baseline", "NVFP4", "FourOverSix", "RaZeR"]
        assert group[0][2] < group[3][2] < min(group[1][2], group[2][2])

    curves = {k: [] for k in ("1.0", "1.01", "1.02")}
    for row in source("sharpness", "curves.csv"):
        values = curves[row["multiplier"]]
        assert len(values) == int(row["step"])
        values.append(float(row["normalized_loss"]))
    assert all(
        len(v) == 2001 and all(math.isfinite(x) and x >= 0 for x in v) for v in curves.values()
    )
    assert max(curves["1.0"]) < 1e-20
    peaks = [v.index(max(v)) for v in list(curves.values())[1:]]
    assert peaks == [r[2] for r in source("sharpness")["rows"][1:]] == [1279, 663]

    regrets = {}
    for setting, method, _, measured in source("bandits")["rows"]:
        mean, se = map(float, measured.split(" ± "))
        regrets.setdefault(setting, []).append([method, mean, se])
    assert len(regrets) == 3
    for rows in regrets.values():
        assert [r[0] for r in rows] == ["HP-GP-TS", "PE-GP-TS", "PE-GP-UCB"]
        assert max(rows[0][1], rows[1][1]) < rows[2][1]

    widths = {}
    for key, _, length, _, se, coverage in source("orca")["rows"]:
        dataset, method = key.split(" / ")
        widths.setdefault(dataset, []).append([method, length, se, coverage])
    assert len(widths) == 3
    for group in widths.values():
        a, b = group
        assert a[0] == "ORCA" and b[0] == "PCP" and a[1] > b[1] and abs(a[3] - b[3]) < 0.01

    slug = "exploring-starts"
    observations = source(slug, "verification.json")
    laps = observations["completed_at_least_one_lap"]
    assert laps == {"1": 14, "8": 24} and observations["runs_per_pseudocount"] == 24
    assert source(slug)["run_count"] == 48
    witness = source(slug, "witness.json")[0]
    assert witness["pseudocount"] == 1 and witness["path_probability"] == "4/25"
    history = [witness["path"][0]["before"]]
    for step in witness["path"]:
        assert step["before"] == history[-1]
        history.append(step["after"])
    assert len(history) == 5 and history[-2:] == witness["closed_policy_set"]
    assert observations["strict_suboptimality_in_every_state"]
    return dict(
        revisions={k: v[0] for k, v in PINS.items()},
        quant=quant,
        curves=curves,
        peaks=peaks,
        regrets=regrets,
        widths=widths,
        history=history,
        laps=laps,
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--directory", type=Path)
    parser.add_argument("--out", type=Path, default=Path("src/reproductions.json"))
    args = parser.parse_args()
    data = extract(args.directory)
    args.out.write_text(
        json.dumps(data, separators=(",", ":"), ensure_ascii=False, allow_nan=False) + "\n"
    )
    print("Verified five public submissions", args.out.stat().st_size, "bytes")

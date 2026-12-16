"""Rebuild the small, fully offline figures from the author's public reports.

Run from the repository root. Use --directory to read locally cached originals,
named after the keys in SOURCES, instead of requesting the public URLs.
"""

import argparse
from collections import Counter
import hashlib
import json
import re
from pathlib import Path
from statistics import median
from urllib.request import urlopen


HALO = (
    "https://ymrohit-halo-competition-entries.static.hf.space/evidence/opt-inkling/inkling_memory/"
)
REPORTS = "https://raw.githubusercontent.com/ymrohit/ouroboros-kernelsmith/b0e8e49f18e94cea21cdb05a3e298b08240dd2ee/reports/"
SOURCES = {
    "ablations_minicpm_multiseed": (
        REPORTS + "ablations_minicpm_multiseed.md",
        "a6fa001e789ee93e970c7652b9b383de3b52698a577d060cd97c6430bd15a952",
    ),
    "rebench_shapes_qwen3.6-27b": (
        REPORTS + "rebench_shapes_qwen3.6-27b.json",
        "4f4490a5b183c59ad16bc3232051d6988b0078903238f5b6c8fc67395a68efc3",
    ),
    "shape": (
        REPORTS + "rebench_shapes_v2_qwen3.6-27b.json",
        "d9bf35abd348d94176b40934b41a361ce3b54526254f18bdb3460a3ed75be22e",
    ),
    "result": (
        HALO + "scale/result.json",
        "360019c43240f728608f42dbd1aed11f0cf74a8e116d9b53d6325b79579ff475",
    ),
    "ab-result": (
        HALO + "ab-result.json",
        "516dbcd18f6b7d0879aae4db4b63dbcd52eca7b52d1198749a81c803284cb99e",
    ),
    "tile128-finalist": (
        HALO + "tile128-finalist.json",
        "a556bd119e5d18e173ed9ca53e5b8d1504eb1e0f8675d9c5615829965677a987",
    ),
    "ada-release-result": (
        HALO + "ada-release-result.json",
        "e2c3f17347dab69715488222a5a2261490e80ee411dee5065d9d6ef52a9169db",
    ),
}


def read(name, folder):
    url, digest = SOURCES[name]
    if folder:
        raw = (folder / (name + Path(url).suffix)).read_bytes()
    else:
        with urlopen(url, timeout=60) as response:
            raw = response.read()
    if hashlib.sha256(raw).hexdigest() != digest:
        raise ValueError("Unexpected contents of " + url)
    if url.endswith(".md"):
        result = {}
        for line in raw.decode().splitlines():
            if re.match(r"^\| (control|no-feedback|distill-only|no-learn) \|", line):
                fields = [s.strip() for s in line.split("|")]
                result[fields[1]] = list(map(float, fields[6].split(", ")))
        assert len(result) == 4 and all(len(row) == 3 and min(row) > 1 for row in result.values())
        return result
    return json.loads(raw)


def kernel(data, first=False):
    summary = data["summary"]
    groups = {key: dict(dimensions=grid, ops=[]) for key, grid in summary["grid"].items()}
    dtypes = summary["dtypes"]
    flat = []
    for op, item in data["per_op"].items():
        group = groups["rope" if "rope" in op else "matrix"]
        cols = group["dimensions"]
        row = []
        for m, n in cols:
            for precision in dtypes:
                (cell,) = [
                    c for c in item["cells"] if (c["M"], c["N"], c["dtype"]) == (m, n, precision)
                ]
                assert cell["status"] == "ok" and cell["vs_maxauto"] != 1
                row.append(cell["vs_maxauto"])
                flat.append(((m, n), row[-1]))
        assert len(row) == len(item["cells"])
        group["ops"].append([op, row])
    assert len(flat) == (376 if first else 440)
    expected = (
        {(16384, 2048): 30, (4096, 8192): 4, (65536, 64): 4}
        if first
        else {(16384, 2048): 46, (4096, 8192): 3, (65536, 64): 2}
    )
    assert Counter(d for d, x in flat if x < 1) == expected
    return dict(dtypes=dtypes, **groups)


def halo(long, short, decoder, tiles):
    assert long["checks_all_passed"] and len(long["pairs"]) == 3
    assert len(short["pairs"]) == 3 and all(all(p["checks"].values()) for p in short["pairs"])

    def measurements(group, key, arms):
        return [round(group[k][key], 2) for k in arms]

    def pair(group, key):
        return measurements(group, key, ("stock", "candidate"))

    names = ["allocated_gib", "warm_tokens_per_second", "complete_seconds"]
    values = []
    for p in long["pairs"]:
        assert all(p["quality"].values())
        assert p["stock_final_adapter"] == p["candidate_final_adapter"]
        values.append(
            dict(
                speed=pair(p["values"], names[1]),
                time=pair(p["values"], names[2]),
                digest=p["stock_final_adapter"],
            )
        )
    for name in names:
        for side in ["stock", "candidate"]:
            assert (
                median(p["values"][side][name] for p in long["pairs"])
                == long["medians"][side][name]
            )
    sampled = sorted(decoder["records"], key=lambda row: row["layer"])
    assert len(sampled) == 24 and sum(s["elements"] for s in sampled) == 110592
    assert decoder["mismatches"] == 0 and not any(s["mismatches"] for s in sampled)
    assert all(s["layer"] == i and s["elements"] == 4608 for i, s in enumerate(sampled))
    assert len(tiles["paired"]["warm_ratios"]) == 2
    return dict(
        memory=pair(long["medians"], names[0]),
        speed=pair(long["medians"], names[1]),
        time=pair(long["medians"], names[2]),
        changes=[round(long["median_paired_change_pct"][k], 2) for k in names],
        pairs=values,
        short=measurements(short["medians"], "peak_mem_allocated_gib", ("stock", "challenger")),
        tileSpeed=measurements(tiles["medians"], "warm_attended_per_s", ("packed", "tile128")),
        decoder=[s["format"] for s in sampled],
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--directory", type=Path)
    parser.add_argument("--out", type=Path, default=Path("src/measurements.json"))
    args = parser.parse_args()
    docs = {name: read(name, args.directory) for name in SOURCES}
    first = docs["rebench_shapes_qwen3.6-27b"]
    second = docs["shape"]
    assert not set(first["per_op"]) & set(second["per_op"])
    assert set(first["per_op"]) | set(second["per_op"]) == {
        k[0] for k in json.loads(Path("src/kernels.json").read_text())
    }
    figures = {
        "arms": docs["ablations_minicpm_multiseed"],
        "original": kernel(first, True),
        "shapes": kernel(second),
        "inkling": halo(
            docs["result"],
            docs["tile128-finalist"]["native"],
            docs["ada-release-result"],
            docs["ab-result"],
        ),
    }
    path = args.out
    path.write_text(json.dumps(figures, separators=(",", ":")) + "\n")
    print(path, path.stat().st_size, "bytes")

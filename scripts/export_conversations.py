"""Export the public results from the frozen browser study. No models or training data.

Optional maintainer tool. Readers can rescore the published JSON without the
archive. Pass the second reader's tests/indirect.py --save file as --indirect.
"""
import argparse
from hashlib import sha256
import json
from pathlib import Path
from zipfile import ZipFile

KIT = "275ad70bd2e52602f4b837053f3f4e771a28c7b80bbc7c956a2f00f0862b371b"
MODELS = {"published": "base", "prototype": "client-ui23"}
BATCHES = ("final", "newset")
OUT = Path("public/work/profile-reasoner/trials.json")


def export(kit, indirect):
    if sha256(kit.read_bytes()).hexdigest() != KIT:
        raise ValueError("This export needs the verified 18 December study archive")
    key = sha256(Path("tests/cases/indirect.txt").read_bytes()).hexdigest()
    with ZipFile(kit) as archive:
        def read(name):
            return json.loads(archive.read("Research-kit/archive/" + name + ".json"))

        counts = json.loads(archive.read("Research-kit/counts.json"))
        runs = read("input-model-lock")
        base = runs["builds"]["base"]["hashes"]
        probe = json.loads(indirect.read_bytes())
        worker = runs["builds"]["client-ui23"]["hashes"]["profile-worker.js"]
        if (probe["promptsSha256"] != key or
                probe["files"]["/profile-worker.js"] != worker or
                probe["files"]["/v3/evidence.json"] != base["v3/evidence.json"]):
            raise ValueError("Indirect comparison used a different worker or corpus")

        timings = read("timings")
        report = {
            "date": "2026-12-18",
            "chrome": timings["base"]["browser"],
            "sourceCommit": runs["commit"],
            "evidenceSha256": base["v3/evidence.json"],
            "archiveSha256": KIT,
            "workers": {},
            "prototypeSharedTopics": [r["topics"] for r in read("client-r23-bench-chromium")["launch"]["predictions"]],
            "indirect": {
                "promptsSha256": probe["promptsSha256"],
                "prototype": [{k: r[k] for k in ("source", "first", "second")} for r in probe["predictions"]],
            },
        }
        for label, model in MODELS.items():
            build = runs["builds"][model]

            def total(group, key, mode=None):
                items = (counts[group][s][model] for s in BATCHES)
                return sum((item[mode] if mode else item)[key] for item in items)

            report["workers"][label] = {
                "sha256": build["hashes"]["profile-worker.js"],
                "staticBytes": build["bytes"],
                "warmMs": [r["ms"] for r in timings[model]["rows"]],
                "otherOpenings": {m: {k: total("main", k, m) for k in ("supported", "endToEnd")}
                                  for m in ("title", "decoy")},
                "twoTopics": {k: total("branches", k) for k in ("n", "earlier", "ask", "switch")},
                "changedValues": {k: total("mutations", k) for k in ("n", "both", "stale")},
                "removeSentence": {"n": len(read(model + "-removal")["rows"]),
                                   "anyCitation": counts["checks"][model]["anySource"]},
                "routine": {k: counts["checks"][model][k] for k in ("same", "correct")},
            }

        # These diagnostics were run on separate variants. They are not a
        # running total of improvements to the selected prototype.
        audit, inputs = counts["audit"], counts["input"]
        report["experiments"] = {
            "preferPrevious": {
                "hits": audit["extra"]["client-r31"]["endToEnd"],
                "routine": inputs["baseline"]["client-r31"]["correct"],
                "changed": inputs["baseline"]["client-r31"]["changed"],
            },
            "removeQuestionMark": inputs["forms"]["only"]["hit"],
            "typing": {
                "questions": inputs["messy"]["client-ui23"]["fact"]["n"],
                "before": inputs["messy"]["client-ui23"]["fact"]["success"],
                "after": inputs["messy"]["client-ui30"]["fact"]["success"],
                "absent": inputs["messy"]["client-ui30"]["absent"]["n"],
                "flagged": inputs["messy"]["client-ui30"]["absent"]["cites"],
            },
        }

        trials = []
        for batch in BATCHES:
            results = {label: read(f"{model}-{batch}-casual-chromium") for label, model in MODELS.items()}
            for label, result in results.items():
                files = result["meta"]["files"]
                if (files["/profile-worker.js"] != report["workers"][label]["sha256"] or
                        files["/v3/evidence.json"] != report["evidenceSha256"] or
                        result["meta"]["browser"] != report["chrome"]):
                    raise ValueError("Study files changed")
            for left, right in zip(*(x["rows"] for x in results.values()), strict=True):
                if any(left[k] != right[k] for k in ("q", "opening", "k", "span", "i", "j")):
                    raise ValueError("Unpaired trials")
                if any(left["first"][k] != right["first"][k] for k in ("ids", "answer", "action")):
                    raise ValueError("The readers did not use identical openings")
                row = {"opening": left["opening"], "openingAnswer": left["first"]["answer"],
                       "question": left["q"],
                       "record": left["k"], "target": left["span"]}
                for label, result in zip(MODELS, (left, right)):
                    answer = result["reply"]
                    row[label] = {"first": result["first"]["ids"], "sources": answer["ids"],
                                  "answer": answer["answer"], "action": answer["action"],
                                  "choices": answer["choices"]}
                trials.append(row)
    return report, trials


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--kit", type=Path, required=True)
    parser.add_argument("--indirect", type=Path, required=True)
    parser.add_argument("--out", type=Path, default=OUT)
    args = parser.parse_args()
    metadata, rows = export(args.kit, args.indirect)
    # One trial per line so a diff identifies each changed answer.
    head = json.dumps(metadata, ensure_ascii=False, indent=2).removesuffix("\n}")
    body = ",\n".join("    " + json.dumps(r, ensure_ascii=False) for r in rows)
    args.out.parent.mkdir(exist_ok=True, parents=True)
    args.out.write_text(head + ',\n  "trials": [\n' + body + '\n  ]\n}\n', encoding="utf-8")
    print(f"Exported {len(rows)} paired conversations to {args.out}")

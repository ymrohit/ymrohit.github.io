"""Repeat single-item and control questions against alternative displayed histories.

The two workers receive the same fictional conversation context. This isolates
selection after reordering. Real UI navigation is covered by positions.py.
"""

import argparse
import json
import os
from hashlib import sha256
from pathlib import Path

from launch import ASK, load_worker, serve, sync_playwright
from probe import url

CHECKS = Path("tests/cases/order-checks.txt")
GUARDS = Path("tests/cases/order-safety.txt")
# Keep the historical control set intact. The two public result passages say
# nothing about team composition. The follow-up reader must explicitly decline.
TEAM_QUESTION = "Are the second and third ones a team project?"


def cases():
    first = ("Three achievements worth discussing?", ["agents", "kernel", "docathon"])
    pair = ("Can you give two examples about GPUs and memory?", ["kernel", "inkling"])
    discussed = ("What about the last one?", ["inkling"])
    read = [s.split("|") for s in CHECKS.read_text().splitlines() if s and not s.startswith("#")]
    histories = {
        "single": [first, ("Tell me about the top one.", ["agents"])],
        "reordered": [
            (first[0], ["docathon", "agents", "kernel"]),
            ("Tell me about the middle one.", ["agents"]),
        ],
        "pair": [pair, discussed],
        "mixed": [
            first,
            ("What about the three hackathons?", ["halo", "small", "neurips"]),
            pair,
            discussed,
        ],
    }
    for name, h in histories.items():
        for kind, position, query in read:
            if name != "mixed" and (kind == "pair") != (name == "pair"):
                continue
            turn = (
                {"oldest": 0, "latest": 2, "trio": 1, "pair": 2, "none": 0}[kind]
                if name == "mixed"
                else 0
            )
            records = h[turn][1]
            if kind != "none" and position != "last" and int(position) > len(records):
                continue
            target = (
                None if kind == "none" else records[-1 if position == "last" else int(position) - 1]
            )
            yield name, h, query, target
    for line in GUARDS.read_text().splitlines():
        if not line or line.startswith("#"):
            continue
        position, query = line.split(" | ")
        h = [("What are your top three achievements?", ["docathon", "agents", "kernel"])]
        if position == "remaining":
            h += [("the last one", ["kernel"]), ("what about the first one", ["docathon"])]
            position = "2"
        target = None if position == "-" else h[0][1][int(position) - 1]
        yield "additional", h, query, target


def replay(browser, site):
    p = browser.new_page()
    errors = []
    p.on("pageerror", lambda error: errors.append(str(error)))
    ids, files = load_worker(p, site)
    p.context.on("request", lambda req: errors.append(req.url))
    predictions = []
    for i, (name, prior, q, expected) in enumerate(cases()):
        p.evaluate("reader.postMessage({type:'forget'})")
        history = [
            {"id": j + 101, "question": question, "sources": sources}
            for j, (question, sources) in enumerate(prior)
        ]
        assert all(set(t["sources"]) <= ids for t in history)
        answer = p.evaluate(
            ASK,
            {
                "id": 1000 + i,
                "type": "ask",
                "question": q,
                "history": history,
                "priorIds": prior[-1][1],
            },
        )
        assert answer["type"] == "answered", answer
        sources = [row["id"] for row in answer["sources"]]
        if q == TEAM_QUESTION and "/v3/reader.bin" in files:
            assert not answer.get("clarify") and not answer.get("action") and not sources
            assert "couldn’t find enough evidence" in answer["answer"], answer
        predictions.append(
            {
                "history": name,
                "question": q,
                "expected": expected,
                "sources": sources,
                "action": answer.get("action"),
            }
        )
    assert not errors, errors
    p.close()
    return {"files": files, "predictions": predictions}


def compare(before, current):
    counts = {
        "references": 0,
        "previous_matches": 0,
        "current_matches": 0,
        "controls": 0,
        "unchanged": 0,
    }
    changes = []
    for a, b in zip(before["predictions"], current["predictions"], strict=True):
        goal = b["expected"]
        assert (a["expected"], a["history"], a["question"]) == (goal, b["history"], b["question"])
        if goal is None:
            counts["controls"] += 1
            counts["unchanged"] += int(a == b)
            if a != b:
                changes.append((a["history"], a["question"], a["sources"], b["sources"],
                                a["action"], b["action"]))
            continue
        counts["references"] += 1
        counts["previous_matches"] += int(a["sources"] == [goal])
        counts["current_matches"] += int(b["sources"] == [goal])
        assert a["sources"] != [goal] or b["sources"] == [goal], (a, b)
        if b["sources"] != [goal]:
            print(b["history"], b["question"], b["sources"], "expected", goal)
    # Explicitly check *all* changes. Historical readers still have to match
    # all 135 controls. The conversation reader has one reviewed refusal.
    expected = ([("additional", TEAM_QUESTION, ["kernel", "agents"], [], None, None)]
                if "/v3/reader.bin" in current["files"] else [])
    assert changes == expected, changes
    assert counts["controls"] == 135 and counts["references"] == 106
    assert counts["current_matches"] >= counts["previous_matches"]
    print(counts)
    return counts


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--baseline", type=Path, required=True, help="Built client from f2edc59")
    parser.add_argument("--save", type=Path)
    args = parser.parse_args()
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=os.getenv("CHROME", "/usr/bin/google-chrome"))
        with serve(args.baseline) as old:
            before = replay(b, old)
        assert (
            before["files"]["/profile-worker.js"]
            == "eb466c6c750c5b1d0f051a50a427cff010f11cef6e1ee702c95506abf31e468c"
        )
        current = replay(b, url)
        counts = compare(before, current)
        if args.save:
            result = {
                "baseline": "f2edc592eeef3449b36dd7f36055f7a5f6b1aaec",
                "chrome": b.version,
                "inputs": {str(f): sha256(f.read_bytes()).hexdigest() for f in (CHECKS, GUARDS)},
                "counts": counts,
                "previous": before,
                "current": current,
            }
            args.save.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n")
        b.close()


if __name__ == "__main__":
    main()

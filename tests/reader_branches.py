"""Controlled two-topic conversations and deliberately missing details."""
import argparse
from hashlib import sha256
import json
import os
from pathlib import Path
from reader_replay import Reader, EVIDENCE, sync_playwright, url

CASES = Path("tests/cases/thread-branches.json")
REPORT = Path("ml/branch-results.json")


def branches(reader, cases, docs):
    def ask_named(key):
        return reader.ask("Tell me about " + docs[key]["title"])

    def matched(reply, key, phrase):
        return reply["sources"] == [key] and phrase in reply["answer"] and not reply["action"]

    rows = []
    for case in cases:
        a, b, other = (case[k] for k in ("first", "second", "other"))
        reader.reset()
        x, y = ask_named(a), ask_named(b)
        pair = reader.history[:]
        opened = x["sources"] == [a] and y["sources"] == [b]
        data = {"opened": opened}

        def score(name, prompt, key, phrase, branch, choice=None):
            reader.history = branch[:]
            result = reader.ask(prompt, choice)
            if key:
                assert phrase in docs[key]["text"]
                hit = matched(result, key, phrase)
            else:
                hit = not result["sources"] and sorted(result["choices"]) == sorted([a, b])
            data[name] = {"sources": result["sources"], "choices": result["choices"],
                          "hit": opened and hit}
            return result

        score("earlier", case["earlier"], a, case["firstValue"], pair)
        score("latest", case["detail"], b, case["secondValue"], pair)
        later = reader.history[:]
        score("carry", case["carry"], a, case["firstValue"], later)
        score("switch", case["switch"], other, case["otherValue"], later)
        ask = score("ask", case["ambiguous"], None, None, pair)
        pending = reader.history[:]
        score("switchPending", case["switch"], other, case["otherValue"], pending)
        if data["ask"]["hit"]:
            for i, key in enumerate(ask["choices"]):
                target = case["firstValue" if key == a else "secondValue"]
                score("button" + str(i), case["ambiguous"], key, target, pair, key)
                phrase = ("I was thinking of the first option", "Make that the second choice please")[i]
                score("typed" + str(i), phrase, key, target, pending)
        rows.append(data)
    return rows


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default=url)
    parser.add_argument("--save", type=Path)
    args = parser.parse_args()
    docs = {r["id"]: r for r in json.loads(EVIDENCE.read_text())}
    cases = json.loads(CASES.read_text())
    assert len(cases) == 24
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROME", "/usr/bin/google-chrome"))
        reader = Reader(browser, args.url, True)
        rows = branches(reader, cases, docs)
        reader.finish()
        browser.close()
    counts = {k: sum(bool(r.get(k, {}).get("hit")) for r in rows)
              for k in ("earlier", "latest", "carry", "switch", "ask", "switchPending",
                        "button0", "button1", "typed0", "typed1")}
    counts["n"] = len(rows)
    report = dict(files=reader.files, casesSha256=sha256(CASES.read_bytes()).hexdigest(),
                  counts=counts, rows=rows)
    print(counts)
    if args.save:
        args.save.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    else:
        assert report == json.loads(REPORT.read_text())


if __name__ == "__main__":
    main()

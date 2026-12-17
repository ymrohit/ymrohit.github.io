"""Check short follow-ups on one previous source, with and without the actual first turn.

The '+' rows ask for a detail in the public record. '-' rows are controls, e.g.
topic switches and requests for missing information. Keeping the earlier record
alone is counted for both groups. Controls have no single expected answer.
"""

import argparse
import json
import os
from hashlib import sha256
from pathlib import Path

from launch import ASK, context, load_worker, sync_playwright
from probe import url

PROMPTS = Path("tests/cases/indirect.txt")


def replay(browser, site, prompts):
    page = browser.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    ids, files = load_worker(page, site)
    page.context.on("request", lambda r: errors.append(r.url))
    corpus = Path("public/v3/evidence.json").read_bytes()
    assert sha256(corpus).hexdigest() == files["/v3/evidence.json"]
    docs = {r["id"]: r for r in json.loads(corpus)}
    assert set(docs) == ids

    def ask(i, question, history):
        data = dict(id=i, type="ask", question=question, **context("questions", history))
        answer = page.evaluate(ASK, data)
        assert answer["type"] == "answered", answer
        chosen = [r["id"] for r in answer["sources"]]
        assert len(chosen) <= 3 and set(chosen) <= ids
        return {"id": i, "question": question, "sources": chosen}

    rows = []
    for line in prompts.splitlines():
        if not line or line.startswith("#"):
            continue
        source, kind, question = line.split("|")
        assert kind in ("+", "-")
        intro = "Tell me about " + docs[source]["title"]
        previous = {"id": 100, "question": intro, "sources": [source]}
        page.evaluate("reader.postMessage({type:'forget'})")
        given = ask(101, question, [previous])
        page.evaluate("reader.postMessage({type:'forget'})")
        first = ask(100, intro, [])
        actual = ask(101, question, [first])
        rows.append(dict(source=source, detail=kind == "+", question=question, intro=intro,
                         supplied=given["sources"], first=first["sources"], second=actual["sources"]))
    assert not errors, errors
    page.close()
    return {"files": files, "predictions": rows}


def counts(rows):
    def held(group, key):
        return sum(r[key] == [r["source"]] for r in group)
    details = [r for r in rows if r["detail"]]
    changes = [r for r in rows if not r["detail"]]
    correct = [r for r in details if r["first"] == [r["source"]]]
    return dict(details=len(details), retained=held(details, "supplied"),
                matched_first=len(correct), matched_both=held(correct, "second"),
                controls=len(changes), controls_retained=held(changes, "supplied"))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--save", type=Path)
    parser.add_argument("--url", default=url)
    args = parser.parse_args()
    prompts = PROMPTS.read_bytes()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROME", "/usr/bin/google-chrome"))
        result = replay(browser, args.url, prompts.decode())
        result.update(chrome=browser.version, promptsSha256=sha256(prompts).hexdigest(),
                      counts=counts(result["predictions"]))
        print(result["counts"])
        browser.close()
    if args.save:
        args.save.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n")
    else:
        original = json.loads(Path("ml/indirect-results.json").read_text())
        for key in ("counts", "promptsSha256", "files", "predictions"):
            assert original[key] == result[key], key


if __name__ == "__main__":
    main()

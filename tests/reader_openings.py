"""Change one part of each conversation while keeping the same scoring rule."""
import argparse
import json
from pathlib import Path
import os
from hashlib import sha256

from reader_replay import ARCHIVE, EVIDENCE, FROZEN, Reader, sync_playwright, url

REPORT = Path("ml/opening-results.json")


def replay(reader, cases, docs, mode):
    outcomes = []
    for i, case in enumerate(cases):
        if case["target"] is None:
            continue
        target = case["record"]
        reader.reset()
        previous = []
        if mode == "decoy":
            other = cases[i + (1 if i % 3 == 0 else -1)]["record"]
            previous = reader.ask("Tell me about " + docs[other]["title"])["sources"]
        title = "Tell me about " + docs[target]["title"]
        first = reader.ask(case["opening"] if mode == "unpunctuated" else title)
        q = case["question"]
        reply = reader.ask(q.removesuffix("?") if mode == "unpunctuated" else q)
        outcomes.append(dict(index=i, previous=previous, first=first["sources"], sources=reply["sources"],
                             found=case["target"] in reply["answer"], action=reply["action"]))
    return outcomes


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default=url)
    parser.add_argument("--save", type=Path)
    args = parser.parse_args()
    docs = {r["id"]: r for r in json.loads(EVIDENCE.read_text())}
    assert sha256(FROZEN.read_bytes()).hexdigest() == ARCHIVE
    cases = json.loads(FROZEN.read_text())["trials"]
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=os.getenv("CHROME", "/usr/bin/google-chrome"))
        reader = Reader(b, args.url, True)
        report = dict(files=reader.files, archiveSha256=ARCHIVE)
        for mode in ("title", "decoy", "unpunctuated"):
            report[mode] = replay(reader, cases, docs, mode)
            print(mode, len(report[mode]), flush=True)
        reader.finish()
        b.close()
    if args.save:
        args.save.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    else:
        assert report == json.loads(REPORT.read_text())


if __name__ == "__main__":
    main()

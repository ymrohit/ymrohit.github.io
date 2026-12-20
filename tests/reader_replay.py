"""Replay the two readers on public conversation prompts in offline Chrome tabs.

Use --previous with the client build from a14b6d5 and --save to measure a
release. Without those options this reproduces the current answers only.
Questions, target text and scoring stay in this driver, outside the worker.
"""
import argparse
from contextlib import ExitStack
from hashlib import sha256
import json
import os
from pathlib import Path
from statistics import median

from launch import ASK, context, exchange, load_worker, serve, sync_playwright
from probe import url

FROZEN = Path("ml/conversation-20261218.json")
ARCHIVE = "f8d22da44c5d6c7bc9b4223c44df72a493c56926c0b2f972ab271023e6fb7476"
REPORT = Path("public/work/profile-reasoner/trials.json")
EVIDENCE = Path("public/v3/evidence.json")


class Reader:
    def __init__(self, browser, site, current):
        self.page = browser.new_page(reduced_motion="reduce")
        self.errors = []
        self.page.on("pageerror", lambda exc: self.errors.append(str(exc)))
        self.ids, self.files = load_worker(self.page, site)
        assert self.files["/v3/evidence.json"] == sha256(EVIDENCE.read_bytes()).hexdigest()
        assert bool(self.page.evaluate("started.verifiedReader")) == current
        self.page.context.on("request", lambda req: self.errors.append(req.url))
        self.n = 0
        self.history = []

    def reset(self):
        self.page.evaluate("reader.postMessage({type:'forget'})")
        self.history = []

    def ask(self, question, choice=None):
        self.n += 1
        request = dict(type="ask", id=self.n, question=question, **context("thread", self.history))
        if choice:
            request["choice"] = choice
        answer = self.page.evaluate(ASK, request)
        assert answer["type"] == "answered", answer
        row = exchange(request, answer)
        row["question"] = answer.get("replyTo") or question
        self.history.append(row)
        options = row.get("pending", [])
        assert set(options + row["sources"]) <= self.ids
        assert not (row["sources"] and options)
        if answer.get("resolved"):
            assert row["sources"] == [answer["resolved"]]
        return dict(sources=row["sources"], answer=answer["answer"], action=answer.get("action"),
                    choices=options, ms=answer["latencyMs"])

    def finish(self):
        assert not self.errors, self.errors
        self.page.close()


def measure(readers, archive, chrome):
    workers = {
        key: dict(sha256=r.files["/profile-worker.js"], readerSha256=r.files.get("/v3/reader.bin"),
                  warmMs=[]) for key, r in readers.items()
    }
    rows = []
    for n, case in enumerate(archive["trials"]):
        row = {k: case[k] for k in ("opening", "question", "record", "target")}
        order = list(readers)
        # Rotate which worker goes first. Use each worker's actual earlier answer.
        for key in (order[::-1] if n % 2 else order):
            reader = readers[key]
            reader.reset()
            first = reader.ask(row["opening"])
            follow = reader.ask(row["question"])
            workers[key]["warmMs"].append(follow.pop("ms"))
            row[key] = dict(first=first["sources"], **follow)
            if key == "previous":
                assert row[key] == case["published"], (n, row, case)
            # Only coalesce the opening text when it is identical.
            assert first["answer"] == case["openingAnswer"], (n, first)
            assert first["sources"] == case["published"]["first"]
            row["openingAnswer"] = first["answer"]
        rows.append(row)
        if (n + 1) % 30 == 0:
            print(n + 1, "conversations per reader", flush=True)
    for name, worker in workers.items():
        print(name, "median", median(worker["warmMs"]), "ms")
    return dict(date="2026-12-20", chrome=chrome, comparisonSha256=ARCHIVE,
                evidenceSha256=archive["evidenceSha256"], workers=workers, trials=rows)


def format_study(report):
    # Keep a conversation on one line so changes to a reply are easy to review.
    head = json.dumps({k: v for k, v in report.items() if k != "trials"},
                      ensure_ascii=False, indent=2).removesuffix("\n}")
    rows = ",\n".join("    " + json.dumps(row, ensure_ascii=False) for row in report["trials"])
    return head + ',\n  "trials": [\n' + rows + '\n  ]\n}\n'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default=url)
    parser.add_argument("--previous", type=Path)
    parser.add_argument("--save", type=Path)
    args = parser.parse_args()
    assert not args.save or args.previous
    assert sha256(FROZEN.read_bytes()).hexdigest() == ARCHIVE
    archive = json.loads(FROZEN.read_text())
    with ExitStack() as stack:
        pw = stack.enter_context(sync_playwright())
        readers = {}
        sites = {}
        if args.previous:
            sites["previous"] = stack.enter_context(serve(args.previous))
        sites["current"] = args.url
        for name, site in sites.items():
            b = pw.chromium.launch(executable_path=os.getenv("CHROME", "/usr/bin/google-chrome"))
            stack.callback(b.close)
            readers[name] = Reader(b, site, name == "current")
        results = measure(readers, archive, b.version)
        for reader in readers.values():
            reader.finish()
    if args.save:
        args.save.write_text(format_study(results), encoding="utf-8")
    else:
        saved = json.loads(REPORT.read_text())
        for name in sites:
            for key in ("sha256", "readerSha256"):
                assert results["workers"][name][key] == saved["workers"][name][key]
            for actual, expected in zip(results["trials"], saved["trials"], strict=True):
                assert actual[name] == expected[name], actual
        print("All recorded turns reproduced.")


if __name__ == "__main__":
    main()

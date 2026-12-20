"""Replay independent discussions with each browser's actual previous selections.

Each blank line starts a new conversation. @1.2 refers to the second displayed
source of the first answer. Missing positions count as failures. Compare exact
source sets before optional personalisation. This test does not score prose.
"""

import argparse
import hashlib
import json
import os
from pathlib import Path
from statistics import median
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
from probe import url
from launch import exchange

RESERVED = {
    "tests/sessions.txt": "28a0b6fedc87657a61b885bb3719b02832e900a41299c485b3fa90b93dad8bd2",
    "tests/discussions.txt": "020bce0d3fda891cb08036dbe0c83060f34736b1e1d12f164cd6922602c9a064",
    "tests/visits.txt": "72b7e870274480d4af99d8ccdd03b9d55975624566668a4481b7203f98d3bf66",
}
BASE = "05560602e73a4241d2d4b663b53363706ce22d41"


def goals(target, previous):
    ids = []
    for val in target.split():
        if val == "-":
            continue
        if val.startswith("@"):
            turn, slot = map(int, val[1:].split("."))
            group = previous[turn - 1]["sources"]
            val = group[slot - 1] if len(group) >= slot else val
        ids.append(val)
    return sorted(set(ids))


def result(rows):
    follow = [r for r in rows if r["turn"] > 1]
    supported = [r for r in rows if r["expected"]]
    unknown = [r for r in rows if not r["expected"]]
    named = [r for r in rows if "@" in r["reference"]]
    return dict(
        total=len(rows),
        exact=sum(r["exact"] for r in rows),
        followups=len(follow),
        followup_exact=sum(r["exact"] for r in follow),
        supported=len(supported),
        supported_exact=sum(r["exact"] for r in supported),
        overlap=sum(bool(set(r["expected"]) & set(r["predicted"])) for r in supported),
        declined_supported=sum(not r["predicted"] for r in supported),
        unsupported=len(unknown),
        correct_declines=sum(r["exact"] for r in unknown),
        positional=len(named),
        positional_exact=sum(r["exact"] for r in named),
        median_ms=median(r["ms"] for r in rows),
    )


def run(browser, suite, target):
    page = browser.new_page(reduced_motion="reduce")
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    assets = {}

    def capture(response):
        path = urlparse(response.url).path
        if path in {"/profile-worker.js","/first-reader.js","/spelling.js"} or path.startswith("/v3/") or path.endswith(".wasm"):
            assets[path] = response

    page.on("response", capture)
    page.add_init_script("""
    window.Worker=class extends Worker{
      constructor(...args){
        super(...args);
        if(String(args[0]).includes("profile-worker"))window.model=this;
      }
    };""")
    page.goto(target, wait_until="domcontentloaded", timeout=65000)
    page.wait_for_selector(".router-state.ready", timeout=95000)
    page.context.set_offline(True)
    page.context.on("request", lambda r: errors.append(r.url))
    files = {
        k: hashlib.sha256(r.body()).hexdigest() for k, r in assets.items() if not k.endswith(".txt")
    }
    rows = []
    for group, dialogue in enumerate(suite.strip().split("\n\n"), 1):
        page.evaluate('model.postMessage({type:"forget"})')
        previous = []
        for turn, line in enumerate(dialogue.splitlines(), 1):
            reference, question = line.split("|", 1)
            expected = goals(reference, previous)
            request = dict(
                type="ask",
                question=question,
                id=5000 + len(rows),
                priorIds=previous[-1]["sources"] if previous else [],
                history=previous[-8:],
            )
            answer = page.evaluate(
                """req=>new Promise((resolve,reject)=>{
              const timer=setTimeout(()=>reject(Error("no answer")),15000);
              function handle({data}) {
                if(data.id!==req.id || data.type==="progress")return;
                clearTimeout(timer);
                model.removeEventListener("message",handle);
                resolve(data);
              }
              model.addEventListener("message",handle);
              model.postMessage(req);
            })""",
                request,
            )
            assert answer["type"] == "answered", answer
            pred = [s["id"] for s in answer["sources"]]
            assert len(set(pred)) == len(pred) <= 3
            exact = sorted(pred) == expected
            if not exact:
                print(
                    f"{group}.{turn}",
                    ",".join(expected) or "-",
                    ">",
                    ",".join(pred) or "-",
                    question[:70],
                )
            rows.append(
                dict(
                    group=group,
                    turn=turn,
                    q=question,
                    reference=reference,
                    expected=expected,
                    predicted=pred,
                    exact=exact,
                    answer=answer["answer"],
                    action=answer.get("action"),
                    ms=answer["latencyMs"],
                )
            )
            previous.append(exchange(request, answer))
    assert not errors, errors
    page.close()
    return dict(files=files, predictions=rows, metrics=result(rows))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--suite", default="tests/discussions.txt")
    parser.add_argument("--save", type=Path)
    parser.add_argument("--url", default=url)
    parser.add_argument(
        "--previous", type=Path, help="saved run of the same suite on the prior release"
    )
    a = parser.parse_args()
    suite = Path(a.suite).read_text()
    digest = hashlib.sha256(suite.encode()).hexdigest()
    if a.suite in RESERVED:
        assert digest == RESERVED[a.suite]
    with sync_playwright() as pw:
        b = pw.chromium.launch(
            headless=True, executable_path=os.getenv("CHROME", "/usr/bin/google-chrome")
        )
        stats = run(b, suite, a.url)
        stats.update(suite=a.suite, sha256=digest, chrome=b.version)
        print(stats["metrics"])
        if a.previous:
            before = json.loads(a.previous.read_text())
            assert before["sha256"] == digest and before["suite"] == a.suite
            assert before["metrics"] == result(before["predictions"])
            assert before["chrome"] == b.version
            assert (
                before["files"]["/profile-worker.js"]
                == "41de57a141de00130bfc1a2a4cca8b69ce21507d3b80695a0676635bf6d8927f"
            )
            stats = dict(
                suite=a.suite,
                sha256=digest,
                chrome=b.version,
                baseline_commit=BASE,
                scoring="Exact unordered source sets in independent conversations, including correct declines. Positions resolve against each worker's own earlier results. A missing position fails. This does not evaluate writing quality.",
                previous={k: before[k] for k in ("files", "metrics", "predictions")},
                current={k: stats[k] for k in ("files", "metrics", "predictions")},
            )
        if a.save:
            a.save.write_text(json.dumps(stats, ensure_ascii=False, indent=2) + "\n")
        b.close()

"""Compare two versioned portfolio workers on the same prompts in Chrome.

No lookups, tuning or evaluation of the questions on a server. Run from the
repository root against a built local preview. Baseline needs git history.
"""

import argparse
from hashlib import sha256
import json
import os
from pathlib import Path
from statistics import median
import subprocess
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright
from probe import probe, read, url

BEFORE = "05560602e73a4241d2d4b663b53363706ce22d41"
QUESTIONS = "tests/recruiters.txt"
DIGEST = "04a5a53df9f6181bc34cb485b3247f50be7d3edb120ecbd22442e9ada14ec8c1"
FRESH_QUESTIONS = "tests/field.txt"
FRESH_DIGEST = "48671327c1a1b6991f3f527999253eee0a549f6e1d50ae2a6fcaa00e3d8bc03b"
assets = {
    "worker": "profile-worker.js",
    "planner": "v3/planner.onnx",
    "corpus": "v3/evidence.json",
    "encoder": "v3/encoder.onnx",
    "table": "v3/words.bin",
    "vocab": "v3/vocab.txt",
    "writer": "v3/writer.onnx",
    "grammar": "v3/writer.json",
}
assets.update(related="v3/related.onnx", memory="v3/memory.bin", dialogue="v3/dialogue.onnx")
extra = {
    "reader": "v3/reader.bin",
    "positions": "v3/positions.onnx",
    "firstReader": "first-reader.js",
    "spelling": "spelling.js",
    "first": "v3/first.bin",
    "letters": "v3/letters.bin",
    "request": "v3/requests.bin",
    "frequencies": "v3/spelling.json",
}


def stats(rows):
    supported = [r for r in rows if r["expected"] != "-"]
    unknown = [r for r in rows if r["expected"] == "-"]
    return {
        "total": len(rows),
        "exact": sum(r["correct"] for r in rows),
        "supported": len(supported),
        "supported_exact": sum(r["correct"] for r in supported),
        "at_least_one_reference": sum(
            bool(set(r["predicted"]) & set(r["expected"].split())) for r in supported
        ),
        "declined_supported": sum(not r["predicted"] for r in supported),
        "unsupported": len(unknown),
        "correct_declines": sum(r["correct"] for r in unknown),
        "median_ms": median(r["latency"] for r in rows),
    }


def run(browser, cases, baseline=False):
    p = browser.new_page()
    files = assets if baseline else {**assets, **extra}
    loaded = {}
    errors = []
    p.on("pageerror", lambda exc: errors.append(str(exc)))
    p.context.on("response", lambda res: loaded.update({urlparse(res.url).path.lstrip("/"): res}))
    manifest = {}
    for key, name in files.items():
        path = "public/" + name
        if baseline:
            body = subprocess.check_output(["git", "show", BEFORE + ":" + path])
            mime = {".js": "text/javascript", ".json": "application/json"}.get(
                Path(name).suffix, "application/octet-stream"
            )
            pattern = "**/" + name + ("*" if key == "worker" else "")
            p.route(
                pattern,
                lambda route, request=None, *, body=body, mime=mime: route.fulfill(
                    body=body, content_type=mime
                ),
            )
        else:
            body = Path(path).read_bytes()
            if key == "vocab":
                # Chrome DevTools may reinterpret untagged text/plain as
                # Windows-1252. Fetch.text() always consumes UTF-8.
                def utf8(route):
                    res = route.fetch()
                    route.fulfill(response=res, content_type="text/plain; charset=utf-8")

                p.route("**/" + name, utf8)
        manifest[key] = {"bytes": len(body), "sha256": sha256(body).hexdigest()}
    answers = probe(p, cases)
    for key, name in files.items():
        assert (
            name in loaded and sha256(loaded[name].body()).hexdigest() == manifest[key]["sha256"]
        ), name
    assert not errors, errors
    if not baseline:
        assert p.evaluate("events.some(e=>e.text==='Reading public evidence')"), (
            "Stale public vectors"
        )
    p.close()
    return {"metrics": stats(answers), "files": manifest, "predictions": answers}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--save", type=Path)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--regression", action="store_true")
    mode.add_argument("--fresh", action="store_true")
    args = parser.parse_args()
    assert urlparse(url).hostname in {"localhost", "127.0.0.1", "::1"}
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            headless=True, executable_path=os.getenv("CHROME", "/usr/bin/google-chrome")
        )
        if args.regression:
            suites = [
                "tests/recruiter-dev.txt",
                "tests/conversation.txt",
                "tests/visitor.txt",
                "tests/unseen.txt",
                "ml/evaluation.txt",
                "ml/dev.txt",
            ]
            cases = [read(f) for f in suites]
            raw = run(browser, sum(cases, []))["predictions"]
            results = {}
            for path, rows in zip(suites, cases):
                results[path] = stats(raw[: len(rows)])
                print(path, results[path])
                raw = raw[len(rows) :]
        else:
            suite, digest = (FRESH_QUESTIONS, FRESH_DIGEST) if args.fresh else (QUESTIONS, DIGEST)
            assert sha256(Path(suite).read_bytes()).hexdigest() == digest
            cases = read(suite)
            results = {
                "suite": suite,
                "sha256": digest,
                "chrome": browser.version,
                "baseline_commit": BEFORE,
                "scoring": "Exact unordered source sets, including empty sets for unsupported prompts. One fixed reference per question. The overlap measure allows extra or missing records. No prose scoring.",
                "previous": run(browser, cases, True),
                "current": run(browser, cases),
            }
            for variant in ("previous", "current"):
                print(variant, results[variant]["metrics"])
        if args.save:
            args.save.write_text(json.dumps(results, indent=2, ensure_ascii=False) + "\n")
        browser.close()

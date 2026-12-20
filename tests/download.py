"""Cold page load, including Web Worker responses, with a second offline phase."""

import argparse
from collections import defaultdict, deque
import hashlib
import json
import os
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright
from probe import url

LIMIT = 50_000_000


def measure(browser, target):
    ctx = browser.new_context(service_workers="block")
    page = ctx.new_page()
    errors, responses, later = [], [], []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    ctx.on("response", lambda response: responses.append(response))
    page.goto(target, wait_until="domcontentloaded", timeout=60000)
    page.wait_for_selector(".router-state.ready", timeout=90000)
    page.evaluate("document.fonts.ready")
    page.wait_for_timeout(400)
    # Use same-origin Resource Timing for both sizes. DevTools can transcode
    # text, undercount the worker script and report negative bytes for a
    # preloaded image. Match every entry once, even on duplicate URLs.
    timings = defaultdict(deque)
    for scope in [page, *page.workers]:
        for name, decoded, encoded, transfer in scope.evaluate(
            """[...performance.getEntriesByType('navigation'),
                ...performance.getEntriesByType('resource')]
                .map(r=>[r.name,r.decodedBodySize,r.encodedBodySize,r.transferSize])"""
        ):
            timings[name].append((decoded, encoded, transfer))
    files = []
    for r in responses:
        src = urlparse(r.url)
        assert src.netloc == urlparse(target).netloc and r.ok, (r.status, r.url)
        assert timings[r.url], ("No Resource Timing entry", r.url)
        decoded, encoded, transfer = timings[r.url].popleft()
        assert decoded > 0 and encoded > 0, ("Incomplete response size", r.url)
        # Early Hints can set transferSize to zero even on a cold navigation.
        # Count that body in full and keep a header estimate for every file.
        headers = max(300, transfer - encoded, r.request.sizes()["responseHeadersSize"])
        files.append(
            {"path": src.path, "bytes": decoded, "encoded": encoded, "headers": headers}
        )
        body = r.body()
        if decoded == len(body):
            files[-1]["sha256"] = hashlib.sha256(body).hexdigest()
    unmatched = [name for name, remaining in timings.items() if remaining]
    assert not unmatched, ("Unmatched Resource Timing entries", unmatched)
    paths = [f["path"] for f in files]
    for name in [
        "reader.bin",
        "first.bin",
        "letters.bin",
        "spelling.json",
        "requests.bin",
        "encoder.onnx",
        "dialogue.onnx",
        "positions.onnx",
        "planner.onnx",
        "related.onnx",
        "writer.onnx",
        "writer.json",
        "vocab.txt",
        "words.bin",
        "memory.bin",
        "evidence.json",
    ]:
        assert paths.count("/v3/" + name) == 1, paths
    assert sum(p.endswith(".wasm") for p in paths) == 1
    assert sum(p.endswith(".woff2") for p in paths) > 0
    assert paths.count("/assets/rohit-yelukati-mahendra.jpg") == 1
    assert "/assets/rohit-avatar.png" not in paths
    body = sum(f["bytes"] for f in files)
    encoded_body = sum(f["encoded"] for f in files)
    transferred = encoded_body + sum(f["headers"] for f in files)
    ctx.on("request", lambda req: later.append(req.url))
    ctx.set_offline(True)
    page.locator("#profile-prompt").fill("What are your strengths?")
    page.locator("#profile-prompt").press("Enter")
    page.wait_for_selector(".claim", timeout=7000)
    page.locator("#halo .work-row").click()
    page.locator(".proof select").select_option("1")
    assert not later and not errors, (later, errors)
    print(
        target,
        len(files),
        "requests",
        body,
        "decoded body bytes",
        encoded_body,
        "encoded body bytes",
        transferred,
        "bytes with estimated headers",
    )
    assert body < LIMIT and transferred < LIMIT
    ctx.close()
    return {"url": target, "files": files, "bytes": body, "encoded": encoded_body, "transfer": transferred}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("targets", nargs="*", default=[url])
    parser.add_argument("--save")
    args = parser.parse_args()
    with sync_playwright() as pw:
        b = pw.chromium.launch(
            headless=True, executable_path=os.getenv("CHROME", "/usr/bin/google-chrome")
        )
        results = [measure(b, target) for target in args.targets]
        b.close()
    if args.save:
        Path(args.save).write_text(json.dumps(results, indent=2) + "\n")

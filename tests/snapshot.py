"""The optional vectors must leave answers grounded in replaceable records."""

from pathlib import Path
import os

from playwright.sync_api import sync_playwright
from probe import probe, read


def check(browser, cases, damaged):
    page = browser.new_page()
    if damaged:
        weights = bytearray(Path("public/v3/memory.bin").read_bytes())
        weights[len(weights) // 2] ^= 127
        page.route(
            "**/v3/memory.bin",
            lambda route: route.fulfill(
                body=bytes(weights), content_type="application/octet-stream"
            ),
        )
    out = probe(page, cases)
    stage = "Encoding public evidence" if damaged else "Reading public evidence"
    assert page.evaluate("stage=>events.some(e=>e.text===stage)", stage)
    page.close()
    return [set(r["predicted"]) for r in out]


with sync_playwright() as pw:
    b = pw.chromium.launch(
        headless=True, executable_path=os.getenv("CHROME", "/usr/bin/google-chrome")
    )
    cases = read("tests/recruiter-dev.txt")
    cached = check(b, cases, False)
    computed = check(b, cases, True)
    assert cached == computed, [r[1] for a, b, r in zip(cached, computed, cases) if a != b]
    print("Cached and re-encoded evidence matched across", len(cases), "questions")
    b.close()

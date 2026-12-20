"""A missing helper must never block a queued question after the core is ready."""

import os
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright
from probe import url


def check(browser, path):
    page = browser.new_page(viewport={"width": 390, "height": 844}, reduced_motion="reduce")
    held, errors = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.add_init_script("""window.sent=0;
        window.Worker=class extends Worker {
          postMessage(data,...rest) {
            if(data.type==="ask") sent++;
            return super.postMessage(data,...rest);
          }
        }""")
    # Make the question wait for the complete model, even on a fast host.
    if path != "v3/first.bin":
        page.route("**/v3/first.bin", lambda route: route.abort())
    page.route(
        lambda address: urlparse(address).path == "/" + path, lambda route: held.append(route)
    )
    page.goto(url, wait_until="domcontentloaded")
    field = page.locator("#profile-prompt")
    text = "What are your strengths?"
    field.fill(text)
    field.press("Enter")
    # Keep the helper held throughout the answer. The worker's usual
    # startup timeout is 90 seconds, so falling back to Retry fails here.
    expect(page.locator(".router-state.ready")).to_be_visible(timeout=25000)
    expect(page.locator(".question-title")).to_have_text(text, timeout=8000)
    expect(page.locator(".claim")).to_have_count(3)
    assert len(held) == 1 and page.evaluate("sent") == 1, (
        path,
        [r.request.url for r in held],
        errors,
    )
    held[0].abort()
    page.context.set_offline(True)
    expect(page.locator(".router-state.ready")).to_be_visible()
    assert not errors, errors
    page.close()
    print("Answered while waiting for", path, flush=True)


def stale(browser):
    # Deliver a well-formed model under the wrong build fingerprint.
    # A successful load of this file would only be visible on later turns.
    p = browser.new_page()
    content = Path("public/v3/positions.onnx").read_bytes() + b"\x80\x06\x01"
    p.route(
        "**/v3/positions.onnx",
        lambda r: r.fulfill(body=content, content_type="application/octet-stream"),
    )
    p.goto(url, wait_until="domcontentloaded")
    expect(p.locator(".router-state.ready")).to_be_visible(timeout=25000)
    assert not p.evaluate(
        """async()=>!!(await (await caches.open("ymrohit-public-models")).match('/v3/positions.onnx'))"""
    )
    p.context.set_offline(True)
    f = p.locator("#profile-prompt")
    for text, count in [
        ("What are your strengths?", 3),
        ("Could you expand on the second example?", 1),
    ]:
        f.fill(text)
        f.press("Enter")
        expect(p.locator(".question-title")).to_have_text(text)
        expect(p.locator(".claim")).to_have_count(count)
    p.close()
    print("Stale list helper left the conversation and cache usable")


def changed_core(browser):
    # The extra field is valid protobuf, but the bytes no longer match the
    # release. A successful inference would silently mix two deployments.
    p = browser.new_page()
    data = Path("public/v3/dialogue.onnx").read_bytes() + b"\x80\x06\x01"
    p.route(
        "**/v3/dialogue.onnx",
        lambda route: route.fulfill(body=data, content_type="application/octet-stream"),
        times=1,
    )
    p.goto(url, wait_until="domcontentloaded")
    expect(p.locator(".router-state.error")).to_be_visible(timeout=25000)
    p.get_by_role("button", name="Retry", exact=True).click()
    expect(p.locator(".router-state.ready")).to_be_visible(timeout=25000)
    p.close()
    print("Retry recovered a mismatched required model")


if __name__ == "__main__":
    assert urlparse(url).hostname in {"localhost", "127.0.0.1", "::1"}
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=os.getenv("CHROME", "/usr/bin/google-chrome"))
        for path in (
            "v3/spelling.json",
            "v3/related.onnx",
            "v3/memory.bin",
            "v3/reader.bin",
            "v3/letters.bin",
            "v3/positions.onnx",
            "v3/requests.bin",
            "v3/first.bin",
            "first-reader.js",
            "spelling.js",
        ):
            check(b, path)
        stale(b)
        changed_core(b)
        b.close()

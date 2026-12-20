"""Measure an interview visit across reloads. Only public binaries may be retained."""

from collections import Counter
from hashlib import sha256
import os
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright
from probe import url

LIMIT = 50_000_000
CACHE = "ymrohit-public-models"
FILES = {
    "/v3/" + name
    for name in (
        "reader.bin",
        "first.bin",
        "letters.bin",
        "requests.bin",
        "encoder.onnx",
        "positions.onnx",
        "words.bin",
        "planner.onnx",
        "writer.onnx",
        "memory.bin",
        "related.onnx",
    )
} | {"/v3/dialogue.onnx", "/vendor/onnxruntime/ort-wasm-simd-threaded.wasm"}
LOCAL = urlparse(url).hostname in {"localhost", "127.0.0.1", "::1"}


def transfers(page):
    # Same-origin browser Resource Timing covers the initial navigation and
    # its worker. transferSize counts encoded bytes plus a header estimate.
    return sum(
        scope.evaluate(
            """performance.getEntries().reduce((total,r)=>total+(r.transferSize||0),0)"""
        )
        for scope in (page, *page.workers)
    )


def ready(page):
    page.wait_for_selector(".router-state.ready", timeout=90000)
    page.evaluate("document.fonts.ready")
    assert page.locator('a[href^="mailto:"]').count() > 0
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")


def question(page):
    field = page.locator("#profile-prompt")
    field.fill("What are your strengths?")
    field.press("Enter")
    page.wait_for_selector(".claim", timeout=12000)
    assert page.locator(".claim").count() == 3


def verified_cache(page):
    files = page.evaluate(
        """async name=>{
      const cache = await caches.open(name);
      const items = await Promise.all((await cache.keys()).map(async req=>{
        const bytes = await (await cache.match(req)).arrayBuffer();
        const hash = await crypto.subtle.digest("SHA-256",bytes);
        const hex = [...new Uint8Array(hash)].map(v=>v.toString(16).padStart(2,"0")).join("");
        return [req.url,hex];
      }));
      return Object.fromEntries(items);
    }""",
        CACHE,
    )
    assert files == {
        url.rstrip("/") + path: sha256(Path("public" + path).read_bytes()).hexdigest()
        for path in FILES
    }
    assert page.evaluate("localStorage.length===0 && sessionStorage.length===0")


def journey(browser):
    ctx = browser.new_context(
        viewport={"width": 390, "height": 844},
        device_scale_factor=2,
        has_touch=True,
        is_mobile=True,
    )
    page = ctx.new_page()
    errors, requests, sizes = [], [], []
    ctx.on("request", lambda r: requests.append(urlparse(r.url).path))
    page.on("pageerror", lambda e: errors.append(str(e)))
    for path in ("", "work/profile-reasoner/", "", "work/halo/", ""):
        page.goto(url + path, wait_until="domcontentloaded", timeout=60000)
        if path:
            page.wait_for_selector(".study")
            page.wait_for_load_state("load")
        else:
            ready(page)
            assert page.locator("#profile-prompt").input_value() == ""
            assert not page.locator(".claim").count()
            page.locator("#learning").click()
            assert "0 local updates" in page.locator("#preferences").inner_text()
            page.get_by_role("button", name="Close", exact=True).click()
            question(page)
            verified_cache(page)
        sizes.append(transfers(page))
    counts = Counter(path for path in requests if path in FILES)
    assert counts == Counter(FILES), counts
    assert not errors, errors
    print(url, "five navigations", sizes, "total", sum(sizes), "all public binaries verified")
    assert 0 < sizes[0] and sum(sizes) < LIMIT

    if LOCAL:
        page.evaluate(
            """async name => (await caches.open(name)).put('/v3/words.bin',new Response('stale'))""",
            CACHE,
        )
        requests.clear()
        page.reload()
        ready(page)
        question(page)
        verified_cache(page)
        assert [path for path in requests if path in FILES] == ["/v3/words.bin"]
        print("replaced only the damaged file")
    ctx.close()


def duplicate(browser):
    ctx = browser.new_context()
    pages = [ctx.new_page(), ctx.new_page()]
    paths = []
    ctx.on("request", lambda r: paths.append(urlparse(r.url).path))
    for page in pages:
        page.goto(url, wait_until="commit")
    for page in pages:
        ready(page)
        question(page)
    counts = Counter(path for path in paths if path in FILES)
    assert counts == Counter(FILES), counts
    ctx.close()
    print("two concurrent tabs shared all large transfers")


def stalled_download(browser):
    page = browser.new_page(viewport={"width": 320, "height": 780}, reduced_motion="reduce")
    page.clock.install()
    held = []
    planner = "/v3/planner.onnx"
    page.route("**" + planner, lambda route: held.append(route), times=1)
    # Keep the optional reader unavailable until the retry, so the
    # unanswered queue and bulk progress counter can both be exercised.
    page.route("**/first-reader.js*", lambda route: route.abort(), times=1)
    page.goto(url)
    field = page.locator("#profile-prompt")
    text = "What are your strengths?"
    field.fill(text)
    field.press("Enter")
    page.wait_for_selector(".queued")
    # The only missing file is the planner. Report its exact fraction of the
    # total, regardless of network compression or the order of the other files.
    total = sum(Path("public" + path).stat().st_size for path in FILES)
    pct = 100 * (total - Path("public" + planner).stat().st_size) // total
    page.wait_for_selector(f'.router-state[aria-valuenow="{pct}"]')
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    assert len(held) == 1
    page.clock.fast_forward(91000)
    page.wait_for_selector(".router-state.error")
    # Complete Playwright's interception after the original worker is gone.
    held.pop().abort()
    assert field.input_value() == text and "Retry" in page.locator(".queued").inner_text()
    page.get_by_role("button", name="Retry", exact=True).click()
    page.wait_for_selector(".claim", timeout=25000)
    assert (
        page.locator(".claim").count() == 3 and page.locator(".question-title").inner_text() == text
    )
    assert page.locator(".queued").count() == 0
    page.close()
    print("stalled at", pct, "percent, resumed with the original question on retry")


def without_storage(browser):
    page = browser.new_page()
    override = """Object.defineProperty(self,"caches",{get(){throw new DOMException("disabled","SecurityError")}});"""
    page.route(
        "**/profile-worker.js*",
        lambda r: r.fulfill(
            content_type="text/javascript",
            body=override + Path("public/profile-worker.js").read_text(),
        ),
    )
    page.goto(url)
    ready(page)
    page.context.set_offline(True)
    question(page)
    assert page.evaluate("caches.keys()") == []
    page.close()
    print("direct download still answers with storage blocked")


with sync_playwright() as pw:
    b = pw.chromium.launch(
        headless=True, executable_path=os.getenv("CHROME", "/usr/bin/google-chrome")
    )
    journey(b)
    if LOCAL:
        duplicate(b)
        stalled_download(b)
        without_storage(b)
    b.close()

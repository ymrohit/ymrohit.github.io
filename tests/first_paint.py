"""The initial form and headline must survive a late application script."""

from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
from probe import url
import os

assert urlparse(url).hostname in {"localhost", "127.0.0.1", "::1"}
with sync_playwright() as pw:
    browser = pw.chromium.launch(
        headless=True, executable_path=os.getenv("CHROME", "/usr/bin/google-chrome")
    )
    for width in [1440, 390, 320]:
        page = browser.new_page(viewport=dict(width=width, height=900), reduced_motion="reduce")
        held, errors = [], []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
        page.route("**/assets/index-*.js", lambda route: held.append(route))
        page.goto(url, wait_until="commit")
        page.wait_for_selector(".hero h1", timeout=10000)
        page.evaluate("document.fonts.ready")
        title = page.locator(".hero h1")
        start = title.inner_text()
        position = title.bounding_box()
        field = page.locator("#profile-prompt")
        first = field.bounding_box()
        q = "What are your strengths?"
        field.fill(q)
        assert len(held) == 1
        held[0].continue_()
        page.wait_for_selector(".router-state.ready", timeout=60000)
        assert title.inner_text() == start and field.input_value() == q
        for initial, after in [(position, title.bounding_box()), (first, field.bounding_box())]:
            assert max(abs(initial[k] - after[k]) for k in initial) < 2, (width, initial, after)
        field.press("Enter")
        page.wait_for_selector(".claim", timeout=6000)
        assert page.locator(".claim").count() == 3 and not errors, errors
        print(width, "stable heading, pre-hydration input preserved and answered")
        page.close()
    browser.close()

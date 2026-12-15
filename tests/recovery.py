"""Local-only worker failure and explicit retry checks."""

from playwright.sync_api import sync_playwright
from probe import url
from urllib.parse import urlparse
import os

assert urlparse(url).hostname in {"localhost", "127.0.0.1", "::1"}

with sync_playwright() as pw:
    b = pw.chromium.launch(
        headless=True, executable_path=os.getenv("CHROME", "/usr/bin/google-chrome")
    )
    for failure in ["constructor", "network", "timeout"]:
        page = b.new_page(reduced_motion="reduce")
        errors = []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        page.set_default_timeout(15000)
        if failure == "constructor":
            page.add_init_script("""
                const Native=window.Worker;
                window.Worker=class extends Native{
                  constructor(...args){
                    window.Worker=Native;
                    throw new DOMException('Disabled for test','SecurityError');
                  }
                };
            """)
        if failure == "network":
            page.route("**/v3/planner.onnx", lambda r: r.abort(), times=1)
        if failure == "timeout":
            page.clock.install()
            page.route(
                "**/profile-worker.js*",
                lambda r: r.fulfill(
                    content_type="text/javascript",
                    body='onmessage=({data})=>{ if(data.type==="load")postMessage({type:"ready"}); }',
                ),
                times=1,
            )
        page.goto(url)
        field = page.locator("#profile-prompt")
        question = "What are your strengths?"
        if failure == "timeout":
            page.wait_for_selector(".router-state.ready")
            field.fill(question)
            field.press("Enter")
            page.wait_for_selector(".command-line[aria-busy=true]")
            page.clock.fast_forward(32000)
        page.wait_for_selector(".router-state.error")
        assert not field.get_attribute("readonly")
        if failure == "timeout":
            assert field.input_value() == question
        assert page.locator(".roles article").count() == 4
        page.locator("#halo .work-row").click()
        assert page.locator('.proof a[href="/work/halo/"]').count()
        page.get_by_role("button", name="Retry", exact=True).click()
        page.wait_for_selector(".router-state.ready", timeout=60000)
        field.fill(question)
        field.press("Enter")
        page.wait_for_selector(".claim")
        assert page.locator(".claim").count() == 3
        assert not errors, errors
        page.close()
        print(failure, "career, study links, retry and next answer passed")
    b.close()

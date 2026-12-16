"""A public study must be useful before a slow model arrives and on failure."""

import os
import json
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
from probe import url

assert urlparse(url).hostname in {"localhost", "127.0.0.1", "::1"}


def run(browser):
    for w in [390, 1440]:
        page = browser.new_page(viewport={"width": w, "height": 880}, reduced_motion="reduce")
        held = []
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.route("**/v3/encoder.onnx", lambda r: held.append(r), times=1)
        page.goto(url + "#neurips/curves", wait_until="domcontentloaded")
        page.set_default_timeout(9000)
        slider = page.get_by_role("slider", name="Explore training step")
        slider.wait_for()
        page.wait_for_timeout(430)
        assert held and page.locator(".router-state.loading").count()
        assert 0 < slider.bounding_box()["y"] < 830, slider.bounding_box()
        slider.press("End")
        assert int(slider.input_value()) == 2000
        page.get_by_role("button", name="Peak 663").click()
        assert int(slider.input_value()) == 663
        if w < 850:
            held.pop().abort()
            page.wait_for_selector(".router-state.error")
        else:
            held.pop().continue_()
            page.wait_for_selector(".router-state.ready", timeout=50000)
        page.wait_for_timeout(260)
        assert int(slider.input_value()) == 663
        assert not errors, errors
        print(
            w, "interacted before model ready, kept selection on", "failure" if w < 850 else "ready"
        )
        page.close()

    # Intercept the published file and remove a required record. A story
    # must drop the dependent visual even though the rendering code exists.
    docs = json.loads(Path("public/v3/evidence.json").read_text())
    for record in docs:
        if record["id"] == "rates":
            record["text"] = record["text"].replace("1,279", "1,250")
    page = browser.new_page(viewport={"width": 390, "height": 844}, reduced_motion="reduce")
    page.route("**/v3/evidence.json", lambda r: r.fulfill(json=docs))
    page.goto(url + "#neurips")
    page.wait_for_selector(".router-state.ready", timeout=50000)
    assert page.locator("#neurips [data-chapter]").count() == 5
    assert not page.locator('[data-figure="curves"],[data-chapter="curves"]').count()
    assert page.locator('[data-figure="widths"]').count() == 1
    assert not page.locator('a[href="#neurips/curves"]').count()
    print("Changed source suppressed its dependent chart")
    page.close()

    for record in docs:
        if record["id"] == "allocation":
            record["text"] += " Revised."
        if record["id"] == "inkling":
            record["text"] += " Revised."
    for w in [390, 1440]:
        page = browser.new_page(viewport={"width": w, "height": 850}, reduced_motion="reduce")
        page.route("**/v3/evidence.json", lambda r: r.fulfill(json=docs))
        page.goto(url + "#halo/tiles", wait_until="domcontentloaded")
        page.wait_for_selector(".router-state.ready", timeout=50000)
        page.wait_for_timeout(340)
        assert page.locator("#halo [data-chapter]").first.get_attribute("data-chapter") == "tiles"
        assert page.locator('[data-figure="tiles"]').count() == 1
        assert page.locator('[data-figure="tiles"]').is_visible()
        assert not page.locator("#halo [data-chapter=memory]").count()
        print(w, "Opened the first remaining chapter with the right graphic")
        page.close()
    page.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        b = pw.chromium.launch(
            headless=True, executable_path=os.getenv("CHROME", "/usr/bin/google-chrome")
        )
        run(b)
        b.close()

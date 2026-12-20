"""Browser review of the static conversation study and its paired results."""

import json
import os
import time
from pathlib import Path
from urllib.parse import urlparse, urljoin
from playwright.sync_api import sync_playwright
from probe import url
from study_pages import check_article

STUDY = urljoin(url, "work/profile-reasoner/")
DATA = Path("public/work/profile-reasoner/trials.json").read_bytes()
TRIALS = json.loads(DATA)["trials"]
EXAMPLE = next(row["question"] for row in TRIALS if row["target"] == "97 tests")
CASES = [row for row in TRIALS if row["question"] == EXAMPLE]


def selected(page, index):
    row = CASES[index]
    assert page.locator("#pick-" + row["record"]).is_checked()
    group = page.locator(".recorded-answers:visible")
    assert group.count() == 1 and group.get_attribute("id") == "replies-" + row["record"]
    for i, side in enumerate(["previous", "current"]):
        answer = row[side]
        result = group.locator(".replay-result").nth(i)
        value = result.locator("strong").inner_text()
        if answer["sources"]:
            assert value in answer["answer"]
        else:
            assert value == "Declined"
        assert result.get_attribute("data-match") == str(i == 1 or index == 1).lower()
    group.locator("summary").click()
    assert group.locator("dd").all_inner_texts() == [
        row["opening"], row["openingAnswer"], row["question"], row["previous"]["answer"], row["current"]["answer"]
    ]
    group.locator("summary").click()


def check_layout(page):
    issues = page.evaluate("""() => {
      const elems = document.querySelectorAll("main, h1, .replay-choices, .replay-result, " +
        "table, figure, summary, .answer-plots, .case-text, .case-intro");
      return [document.documentElement, ...elems].filter(e =>
        e.clientWidth && e.scrollWidth > e.clientWidth + 1).map(e =>
        [e.className || e.tagName,e.clientWidth,e.scrollWidth]);
    }""")
    assert not issues, (page.viewport_size, issues[:4])


def check(browser, engine, mobile):
    page = browser.new_page(
        java_script_enabled=not mobile, has_touch=mobile,
        viewport={"width": 390 if mobile else 1440, "height": 920},
        reduced_motion="reduce" if mobile else "no-preference",
    )
    errors, requests = [], []
    page.on("request", lambda r: requests.append(urlparse(r.url).path))
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.set_default_timeout(8000)
    assert page.goto(STUDY, wait_until="load").ok
    # Firefox with page scripts disabled can leave fonts.ready unresolved.
    # Query the loaded state synchronously and bound the wait.
    deadline = time.monotonic() + 6
    while page.evaluate("document.fonts.status") != "loaded":
        assert time.monotonic() < deadline, "Font loading timed out"
        page.wait_for_timeout(50)
    check_article(page)
    assert not [r for r in requests if r.endswith((".js", ".onnx", ".json", ".wasm", ".bin"))], requests
    assert page.locator("input[type=radio]").count() == 3
    assert page.locator(".answer-plots .hit").count() == 68
    assert page.locator(".answer-plots .miss").count() == 172
    assert page.locator("a[href^='#']").evaluate_all(
        "links=>links.every(a => document.getElementById(a.hash.slice(1)))"
    )
    assert page.evaluate("""() => {
      const ids = [...document.querySelectorAll("[id]")].map(e=>e.id);
      return ids.length === new Set(ids).size;
    }""")
    if engine == "chromium" and not mobile:
        with page.expect_download() as item:
            page.locator(".study-download").click()
        assert item.value.path().read_bytes() == DATA
    page.context.set_offline(True)
    requests.clear()
    if mobile:
        for i in (1, 2, 0):
            page.locator(".replay-choices label").nth(i).tap()
            selected(page, i)
            check_layout(page)
    else:
        for i in (0, 1, 2):
            if i:
                page.locator("input:checked").press("ArrowRight")
            selected(page, i)
        page.locator("input:checked").press("ArrowLeft")
        assert page.locator("#pick-controls").is_checked()
    # Check the full set of 20 launch comparisons as well as the smaller
    # comparison tables. Closed details would otherwise conceal overruns.
    for summary in page.locator(".case-text summary").all():
        summary.click()
    assert page.locator("#questions .turn-check:visible").count() == 60
    assert page.locator("#questions tbody tr:visible").count() == 480
    assert page.locator("#misses .turn-check:visible").count() == 7
    for width in ([320, 375, 390, 480, 740] if mobile else [768, 960, 961, 1024, 1280, 1440, 1920]):
        page.set_viewport_size({"width": width, "height": 920})
        check_layout(page)
    assert not errors and not requests, (errors, requests)
    page.close()
    print(engine, "touch without scripts" if mobile else "keyboard", "passed")


def project_link(browser, engine):
    # A link into the work section must open the correct figure even before
    # model startup, including when returning from the end of the article.
    for width, height in [(1280, 720), (390, 844)]:
        page = browser.new_page(viewport={"width": width, "height": height},
                                has_touch=width < 500, reduced_motion="reduce")
        page.set_default_timeout(10000)
        page.route("**/profile-worker.js*", lambda route: route.abort())
        page.goto(urljoin(url, "#profile-reasoner"))
        metrics = page.locator(".release-metrics:visible")
        metrics.wait_for()
        page.locator('.router-state.error').wait_for()
        assert page.locator("#profile-reasoner .work-row").get_attribute("aria-expanded") == "true"
        assert metrics.locator(".followup-study b").inner_text() == "29 / 32"
        if width == 1280 and engine == "chromium":
            assert metrics.evaluate("el=>el.closest('.proof').scrollHeight <= el.closest('.proof').clientHeight+1")
        link = metrics.locator(".followup-study")
        link.tap() if width < 500 else link.click()
        page.wait_for_url(STUDY + "#follow-ups")
        assert "29 of 32" in page.locator("#follow-ups").inner_text()
        back = page.locator('footer a[href="/#profile-reasoner"]')
        back.tap() if width < 500 else back.click()
        metrics.wait_for()
        assert metrics.locator(".graph-line").count() == 8
        page.close()
    print(engine, "project link with blocked model and return from study passed")


if __name__ == "__main__":
    with sync_playwright() as pw:
        for name in os.getenv("ENGINES", "chromium firefox webkit").split():
            executable = os.getenv("CHROME", "/usr/bin/google-chrome") if name=="chromium" else os.getenv(name.upper())
            browser = getattr(pw, name).launch(executable_path=executable)
            for phone in (False, True):
                check(browser, name, phone)
            project_link(browser, name)
            browser.close()

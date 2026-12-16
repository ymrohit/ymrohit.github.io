"""Check the live article figures, local follow-ups, and reading without clicks."""

import os, json
from pathlib import Path
from playwright.sync_api import sync_playwright
from probe import url

series = {
    "neurips": ("reproductions", "quantisation", "curves", "regrets", "widths", "cycle"),
    "halo": ("memory", "packed", "tiles", "parity", "timing", "decoder"),
    "ouroboros-kernelsmith": ("stability", "learning", "judge", "seeds", "overflow", "shapeGrid"),
}
data = json.loads(Path("src/measurements.json").read_text())
reproductions = json.loads(Path("src/reproductions.json").read_text())


def open_page(browser, touch):
    w, h = (390, 844) if touch else (1440, 950)
    p = browser.new_page(
        viewport={"width": w, "height": h}, has_touch=touch, reduced_motion="reduce"
    )
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.goto(url, wait_until="domcontentloaded")
    p.wait_for_selector(".router-state.ready", timeout=95000)
    p.evaluate("document.fonts.ready")
    p.context.set_offline(True)
    p.context.on("request", lambda r: errors.append(r.url))
    p.set_default_timeout(6000)
    p.mouse.move(1, 1)
    return p, errors


def see(el):
    el.evaluate("e=>scrollBy(0,e.getBoundingClientRect().top+e.offsetHeight/2-innerHeight*.43)")
    el.page.wait_for_timeout(260)


def inspect_grid(p, touch=False):
    grid = p.locator(".shape-grid:visible").first
    for name, total, lost in [("First 32 kernels", 376, 38), ("Next 37 kernels", 440, 51)]:
        button = p.get_by_role("button", name=name, exact=True).first
        if touch:
            button.tap()
        else:
            button.click()
        assert grid.locator("[data-cell]").count() == total
        assert grid.locator("[data-loss=true]").count() == lost
        assert f"{total} measurements" in p.locator(".heatmap:visible").first.inner_text()
        assert p.evaluate("innerWidth>=document.documentElement.scrollWidth")
        if touch:
            grid.locator("[data-cell='5']").tap()
            before = int(grid.get_attribute("aria-valuenow"))
            assert abs(before - 6) < 2, before
            p.get_by_role("button", name="Next measurement").tap()
            assert int(grid.get_attribute("aria-valuenow")) == before + 1
            p.get_by_role("button", name="Previous measurement").tap()
            assert int(grid.get_attribute("aria-valuenow")) == before
        else:
            p.mouse.move(1, 1)
            grid.press("Home")
            assert int(grid.get_attribute("aria-valuenow")) == 1
            grid.press("ArrowRight")
            grid.press("ArrowDown")
            assert "bf16" in grid.get_attribute("aria-valuetext").lower()
            grid.press("End")
            assert int(grid.get_attribute("aria-valuenow")) == total
            assert "bf16" in grid.get_attribute("aria-valuetext").lower()
            grid.press("ArrowUp")
            assert "fp16" in grid.get_attribute("aria-valuetext").lower()
            assert grid.locator(".selected").count() == 1
            assert p.locator(".shape-readout code").first.inner_text() in grid.get_attribute(
                "aria-valuetext"
            )


def check_study(illustration, key):
    if key == "curves":
        chart = illustration.locator(".loss-chart input")
        chart.press("Home")
        assert int(chart.input_value()) == 0
        for peak in [663, 1279]:
            illustration.get_by_role("button", name=f"Peak {peak:,}").click()
            assert int(chart.input_value()) == peak
            assert chart.get_attribute("aria-valuetext").startswith(f"Step {peak}.")
        assert illustration.locator(".trajectory").count() == 3
    if key == "quantisation":
        for corpus, rows in reproductions["quant"].items():
            illustration.locator("select").select_option(corpus)
            assert illustration.locator("tbody tr").count() == 4
            for fmt, paper, value in rows:
                assert f"{value:.5f}" in illustration.inner_text()
    if key in ("regrets", "widths"):
        for setting, rows in reproductions[key].items():
            illustration.locator("select").select_option(setting)
            assert illustration.locator(".trial-bar").count() == len(rows)
            text = illustration.inner_text()
            for name, value, se, *coverage in rows:
                assert name in text
                assert (f"{value:.3f}" if key == "regrets" else f"{value:.2f}") in text
                if coverage:
                    assert f"{100 * coverage[0]:.2f}%" in text
    if key == "cycle":
        assert (
            illustration.locator(".policy-path li span").all_text_contents()
            == reproductions["history"]
        )
        assert illustration.locator(".graph-line b").all_inner_texts() == ["14", "24"]


def desktop(browser):
    p, errors = open_page(browser, False)
    for project, keys in series.items():
        root = p.locator("#" + project)
        row = root.locator(".work-row")
        row.click()
        p.mouse.move(1, 1)
        items = root.locator("li[data-chapter]")
        assert items.evaluate_all("xs=>xs.map(x=>x.dataset.chapter)") == list(keys)
        for i, key in enumerate(keys):
            passage = items.nth(i)
            see(passage)
            assert passage.locator(".chapter-link").get_attribute("aria-current") == "location", (
                key,
                p.locator(".proof-heading").all_text_contents(),
            )
            assert "0" + str(i + 1) + " / 06" in p.locator("aside .proof-heading").inner_text()
            assert passage.locator(".chapter-link").evaluate(
                "n=>parseFloat(getComputedStyle(n).fontSize)>=18"
            )
            if i == 0:
                continue
            illustration = p.locator("aside .article-figure")
            assert illustration.get_attribute("data-figure") == key
            assert illustration.locator('a[href^="https://"]').count()
            if project == "neurips":
                check_study(illustration, key)
            if key == "parity":
                assert illustration.locator(".tensor-checks i").count() == 240
            if key == "decoder":
                assert illustration.locator(".layer-checks i").count() == 24
            if key == "timing":
                for n, pair in enumerate(data["inkling"]["pairs"], 1):
                    illustration.get_by_role("button", name=f"Pair {n}").click()
                    text = illustration.locator(".timings").inner_text()
                    for v in pair["time"] + pair["speed"]:
                        assert f"{v:.2f}" in text, (text, v)
            if key == "seeds":
                for n in range(3):
                    illustration.get_by_role("button", name=f"Seed {n}").click()
                    for run in data["arms"].values():
                        assert f"{run[n]:.3f}×" in illustration.inner_text()
            if key == "shapeGrid":
                inspect_grid(p)
            p.mouse.move(1, 1)
        # Explicit keyboard selection should also update both columns.
        see(items.nth(2))
        items.nth(1).locator(".chapter-link").focus()
        p.wait_for_timeout(190)
        assert p.locator("aside .article-figure").get_attribute("data-figure") == keys[1], (
            project,
            p.locator("aside .proof").first.inner_text()[:100],
            p.evaluate("document.activeElement.outerHTML.slice(0,150)"),
        )
        row.click()
        print(project, "six scroll-linked passages, keyboard and reported numbers verified")
    p.locator("#writing button.link").click()
    for href, content in [
        ("blog/YMRohit/ouroboros", "learning"),
        ("blog/YMRohit/ouroboros-kernel-mint", "seeds"),
        ("opt-inkling.html", "53.63"),
    ]:
        row = p.locator('#writing a[href$="' + href + '"]')
        row.hover()
        p.wait_for_timeout(360)
        if content == "53.63":
            assert content in p.locator("aside .proof").inner_text()
        else:
            assert p.locator("aside .article-figure").get_attribute("data-figure") == content
    assert not errors, errors
    p.close()
    print("The two original articles and the Halo report each opened their own visual")


def touch(browser):
    p, errors = open_page(browser, True)
    for project, keys in series.items():
        root = p.locator("#" + project)
        row = root.locator(".work-row")
        row.tap()
        p.wait_for_timeout(200)
        header = p.locator(".identity-nav").bounding_box()
        top = header["y"] + header["height"]
        assert top <= row.bounding_box()["y"] <= top + 25
        assert top < root.locator(".proof").bounding_box()["y"] < 360
        assert root.locator(".chapters .article-figure").count() == 5
        for key in keys[1:]:
            section = root.locator("[data-chapter=" + key + "]")
            see(section)
            assert section.locator(".chapter-link").evaluate(
                "n=>parseFloat(getComputedStyle(n).fontSize)>=18"
            )
            assert section.locator(".article-figure").get_attribute("data-figure") == key
            assert p.evaluate("innerWidth>=document.documentElement.scrollWidth")
        if project == "ouroboros-kernelsmith":
            inspect_grid(p, True)
        row.tap()
    field = p.locator("#profile-prompt")
    for question, figure in [
        ("How much memory did Halo save?", "memory"),
        ("How did this optimisation work?", "packed"),
        ("What did you test on the 4090?", "decoder"),
    ]:
        field.fill(question)
        field.press("Enter")
        p.wait_for_function(
            "q=>document.querySelector('.question-title')?.textContent===q", arg=question
        )
        assert p.locator(".claim .article-figure").first.get_attribute("data-figure") == figure, (
            p.locator(".claim").all_inner_texts()
        )
    link = p.locator(".read-chapter a")
    assert link.get_attribute("href") == "#halo/decoder"
    for _ in range(2):
        link.tap()
        target = p.locator("#halo [data-chapter=decoder]")
        target.wait_for()
        p.wait_for_timeout(400)
        assert 100 < target.bounding_box()["y"] < 145, target.bounding_box()
        assert p.evaluate("location.hash") == "#halo/decoder"
        p.locator("#halo .work-row").tap()
    assert p.locator(".discussion span").last.inner_text() == "3 / 3"
    assert not errors, errors
    p.close()
    print("Touch figures, offline conversation and repeated study links verified")


def direct_links(browser):
    for w, path in [(1440, "kernels/shape-grid"), (390, "halo/tiles"), (320, "kernels/shape-grid")]:
        p = browser.new_page(viewport={"width": w, "height": 890}, reduced_motion="reduce")
        errors = []
        p.on("pageerror", lambda e: errors.append(str(e)))
        p.goto(url + "#" + path, wait_until="domcontentloaded")
        p.wait_for_selector(".router-state.ready", timeout=85000)
        p.context.set_offline(True)
        p.context.on("request", lambda r: errors.append(r.url))
        p.set_default_timeout(5500)
        for name, key in [
            (path, path.split("/")[1].replace("-g", "G")),
            ("halo/timing", "timing"),
            ("kernels/seeds", "seeds"),
        ]:
            if name != path:
                p.evaluate("target=>location.hash=target", name)
            chapter = p.locator('[data-chapter="' + key + '"]')
            chapter.locator(".chapter-link").wait_for()
            p.wait_for_timeout(480)
            rect = chapter.bounding_box()
            assert rect["y"] < 470 and rect["y"] + rect["height"] > 130, (name, w, rect)
            if w > 850:
                assert (
                    chapter.locator("a.chapter-link").get_attribute("aria-current") == "location"
                ), (name, w, rect)
                assert p.locator("aside .article-figure").get_attribute("data-figure") == key
            else:
                assert p.locator(".identity-nav").bounding_box()["height"] <= rect["y"] + 3, (
                    name,
                    w,
                    rect,
                )
                assert chapter.locator(".article-figure").get_attribute("data-figure") == key
            assert p.evaluate("location.hash") == "#" + name
        p.go_back()
        p.wait_for_function("location.hash==='#halo/timing'")
        p.wait_for_selector("[data-chapter=timing]")
        p.wait_for_timeout(330)
        if w > 850:
            assert p.locator("aside .article-figure").get_attribute("data-figure") == "timing"
        for target, project in [
            ("kernels", "ouroboros-kernelsmith"),
            ("halo", "halo"),
            ("neurips", "neurips"),
        ]:
            p.evaluate("key=>location.hash=key", target)
            region = p.locator("#" + project)
            row = region.locator(".work-row")
            p.wait_for_timeout(415)
            assert row.get_attribute("aria-expanded") == "true"
            assert 20 < row.bounding_box()["y"] < 480, (target, w, row.bounding_box())
            first = series[project][0]
            p.evaluate("key=>location.hash=key", target + "/" + first)
            p.wait_for_timeout(420)
            if w <= 850:
                chart = region.locator(".proof")
                header = p.locator(".identity-nav").bounding_box()["height"]
                assert header <= chart.bounding_box()["y"] <= header + 24, (
                    target,
                    w,
                    chart.bounding_box(),
                )
            else:
                assert (
                    region.locator(".chapter-link").first.get_attribute("aria-current")
                    == "location"
                )
        assert not errors, errors
        p.close()
        print(w, "direct chapter links and back navigation verified")


if __name__ == "__main__":
    with sync_playwright() as pw:
        b = pw.chromium.launch(
            headless=True, executable_path=os.getenv("CHROME", "/usr/bin/google-chrome")
        )
        desktop(b)
        touch(b)
        direct_links(b)
        b.close()

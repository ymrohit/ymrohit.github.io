"""Exercise the local portfolio and deep links on a built site."""

from playwright.sync_api import sync_playwright
from probe import url
from pathlib import Path
import json, os

with sync_playwright() as pw:
    browser = pw.chromium.launch(
        headless=True, executable_path=os.getenv("CHROME", "/usr/bin/google-chrome")
    )
    p = browser.new_page(viewport={"width": 1280, "height": 900}, reduced_motion="reduce")
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.goto(url, wait_until="domcontentloaded")
    p.wait_for_selector(".router-state.ready", timeout=60000)
    p.set_default_timeout(12000)
    p.evaluate("document.fonts.ready")
    p.context.set_offline(True)
    network = []
    p.on("request", lambda req: network.append(req.url))

    def click(text):
        p.get_by_role("button", name=text, exact=True).first.click()

    def snap(section, name):
        p.locator(section).first.evaluate('n=>n.scrollIntoView({block:"start"})')
        p.screenshot(path="screenshots/" + name + ".png")

    assert not p.locator("textarea, .experiment, .trace").count()
    for label in ["Test the model", "Compare a job", "Change a fact"]:
        assert not p.get_by_text(label, exact=True).count()
    chart = p.locator(".wait-feature .wait-summary")
    assert "Before · Waiting" in chart.inner_text() and "After · Ready" in chart.inner_text()
    p.get_by_role("slider", name="Explore page wait time").press("End")
    assert "Before · Ready" in chart.inner_text() and "At 10s" in chart.inner_text()
    p.locator("#learning").click()
    assert p.locator("dialog").is_visible()
    assert not p.locator("dialog textarea").count()
    click("Close")
    expected = {
        "xeal-ai": ("Python / AI Developer", "April 2023 – present"),
        "xeal-python": ("Python Developer", "2021 – April 2023"),
        "anthology": (
            "ML Engineer: Inference Optimization and GPU Kernels",
            "October – November 2026",
        ),
        "hertfordshire": ("Casual Researcher", "2022"),
    }
    p.locator('nav a[href="#experience"]').click()
    p.wait_for_selector('nav a[href="#experience"][aria-current="location"]')
    assert p.locator(".roles article").evaluate_all("els=>els.map(el=>el.id)") == list(expected)
    for key, (title, dates) in expected.items():
        role = p.locator("#" + key)
        assert role.locator("h4").inner_text() == title
        assert dates in role.locator(".role-meta").inner_text()
    assert p.locator("#education .degree").count() == 2
    for record in json.loads(Path("public/v3/evidence.json").read_text()):
        if record["url"].startswith("#"):
            assert p.locator(record["url"]).count() == 1, record["url"]
    snap("#experience", "career")
    p.locator('nav a[href="#education"]').click()
    p.wait_for_selector('nav a[href="#education"][aria-current="location"]')
    p.locator('nav a[href="#work"]').click()
    p.locator("#halo .work-row").click()
    p.locator(".proof select").select_option("1")
    assert "137.8" in p.locator(".proof").inner_text()
    p.locator("#ouroboros-kernelsmith .work-row").click()
    assert "2.0381" in p.locator(".proof").inner_text()
    assert p.locator(".kernel-chart i").count() == 69
    p.locator(".proof select").select_option("68")
    assert "1.1132" in p.locator(".proof").inner_text()
    p.locator("#profile-reasoner .work-row").click()
    # Opening a short item is deliberate. A neighbouring item nearer the
    # centre must not replace its chart while the open row is fully visible.
    p.mouse.move(1,1)
    p.locator("#profile-reasoner").evaluate("el=>scrollBy(0,el.getBoundingClientRect().top-110)")
    p.wait_for_timeout(370)
    results = p.locator(".release-metrics")
    versions = json.loads(Path("ml/launch-results.json").read_text())["versions"]
    scores = [v["metrics"]["all"] for v in versions]
    assert results.locator(".graph-line b").all_inner_texts() == [str(s["matched"]) for s in scores]
    assert results.locator(".graph-line>span").first.inner_text()=="Launch"
    assert results.locator(".graph-line>span").last.inner_text()=="Current"
    assert results.locator("a[href$='#questions']").count() == 1
    assert results.locator(".record-test a").get_attribute("href") == "/work/profile-reasoner/#checks"
    checks = [json.loads(Path(f"ml/{name}-results.json").read_text())["current"]["metrics"]
              for name in ("session", "visit", "discussion", "interview", "field")]
    matches, total = (sum(row[k] for row in checks) for k in ("exact", "total"))
    assert results.locator(".record-test b").inner_text() == f"{matches} / {total}"
    assert f"missed {total-matches} questions" in results.locator(".record-test").inner_text()
    p.screenshot(path="screenshots/site-study.png")
    # Once the open row has left the screen, ordinary reading takes over.
    p.locator("#openscenesense").evaluate('e=>e.scrollIntoView({block:"center"})')
    p.wait_for_selector('aside [data-study="openscenesense"]',timeout=5000)
    click("Browse all 32 articles and reports ↓")
    assert p.locator(".catalog a").count() == 32
    p.locator(".filters select").select_option("ICML")
    assert p.locator(".catalog a").count() == 15
    p.locator(".filters select").select_option("All")
    p.locator(".filters input").fill("referee")
    assert p.locator(".catalog a").count() == 1
    p.locator(".filters input").fill("")
    snap("#writing", "writing")
    for width in [390, 320]:
        p.set_viewport_size({"width": width, "height": 844})
        snap("#content", "fresh-phone" + str(width))
        assert p.evaluate("document.documentElement.scrollWidth<=window.innerWidth")
    assert not errors, errors
    assert not network, network
    print("No network requests during offline browsing")
    p.context.set_offline(False)
    for file in Path("dist/client/work").glob("*/index.html"):
        path = "work/" + file.parent.name + "/"
        r = p.goto(url.rstrip("/") + "/" + path)
        assert r.ok and p.locator(".study article").count() == 1, path
        assert (
            p.locator('link[rel="canonical"]').get_attribute("href")
            == "https://ymrohit.com/" + path
        )
        assert p.evaluate("document.documentElement.scrollWidth<=window.innerWidth"), path
        print(path, p.title())
    assert not errors, errors
    browser.close()

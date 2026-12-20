"""Shareable readable studies, including diagrams without the model or scripts."""

from pathlib import Path
import os
import json
from playwright.sync_api import sync_playwright
from probe import url

studies = {
    "halo": ("30.97", "53.63", "22.66", "240", "3.05%", "1.51%", "110,592"),
    "ouroboros-kernelsmith": ("30 / 60", "46 / 72", "1.141×", "1.017×", "345"),
    "profile-reasoner": ("Launch", "First V3", "Current", "MiniLM", "All 60 questions", "Early reader", "144 / 144", "534 / 541", "12 of 32", "29 of 32"),
    "neurips": ("RaZeR", "Sharpness", "GP Bandits", "ORCA", "Exploring Starts"),
    "crucible-studio": ("39.2%", "52.5%"),
    "docathon-2026": ("ymrohit", "47 points", "31 points", "torch.no_grad()", "#182559", "#19518", "#3881"),
    "openscenesense": ("Managed", "Ollama", "Provider", "JSON"),
    "openscenesense-ollama": ("Managed", "Ollama", "Provider", "JSON"),
}


def check_article(page):
    scripts = page.locator("script")
    assert scripts.count() == 1
    assert page.locator('head > script[type="application/ld+json"]:not([src])').count() == 1
    graph = json.loads(scripts.text_content())["@graph"]
    article, = [item for item in graph if item["@type"] == "Article"]
    headline = " ".join(page.locator("h1").inner_text().split())
    assert article["headline"] == headline
    assert article["url"] == page.locator("link[rel=canonical]").get_attribute("href")
    author, = [item for item in graph if item["@id"] == article["author"]["@id"]]
    assert author["name"] == page.locator("a[rel=author]").inner_text().strip()
    links = page.locator("article a").evaluate_all("xs => xs.map(a=>a.href)")
    for citation in article["citation"]:
        assert citation["url"] in links, citation


def run(browser):
    p = browser.new_page(java_script_enabled=False)
    scripts = []
    p.on(
        "request",
        lambda r: scripts.append(r.url) if r.resource_type in ("script", "fetch", "xhr") else None,
    )
    for project, labels in studies.items():
        path = f"work/{project}/"
        p.goto(url.rstrip("/") + "/" + path, wait_until="load")
        assert (
            p.locator("link[rel=canonical]").get_attribute("href") == "https://ymrohit.com/" + path
        )
        assert p.locator("main figure").count()
        check_article(p)
        body = p.locator("main").inner_text()
        for label in labels:
            assert label in body, (project, label)
        if project == "profile-reasoner":
            assert p.locator(".history-bars b").all_inner_texts() == ["25", "11", "44", "45", "46", "46", "46", "51"]
            assert p.locator("#checks tbody tr").count() == 6
            p.locator("#misses summary").click()
            assert p.locator("#misses .turn-check:visible").count() == 7
            assert "What was he paid to do for the university?" in p.locator("#misses").inner_text()
            assert p.locator("#questions details").count() == 20
            p.locator("#questions summary").first.click()
            assert p.locator("#questions details[open] tbody tr:visible").count() == 24
        if project == "halo":
            assert p.locator('a[href$="opt-inkling.html"]').count()
            assert p.locator('a[href$="/scale/result.json.html"]').count()
        if project == "ouroboros-kernelsmith":
            assert p.locator('a[href*="blog/YMRohit/ouroboros"]').count() == 2
        for w in [320, 390, 768, 1440]:
            p.set_viewport_size({"width": w, "height": 900})
            p.evaluate("document.fonts.ready")
            issues = p.evaluate("""()=>{
              const main=document.querySelector('main').getBoundingClientRect();
              return [(main.left < 12 || Math.abs(main.left+main.right-innerWidth)>2),
                ...[document.documentElement,...document.querySelectorAll("table,figure,.study,.study-bars")].map(n=>n.scrollWidth-n.clientWidth>1)];
            }""")
            assert not any(issues), (project, w, issues)
            if w in [320, 1440] and project in ("halo", "ouroboros-kernelsmith"):
                Path("screenshots").mkdir(exist_ok=True)
                p.locator("figure").first.scroll_into_view_if_needed()
                p.screenshot(path=f"screenshots/study-{project}-{w}.png")
        print(project, "verified")
    assert not scripts, scripts
    p.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            headless=True, executable_path=os.getenv("CHROME", "/usr/bin/google-chrome")
        )
        run(browser)
        browser.close()

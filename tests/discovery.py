"""Check the actual crawler responses, including any CDN edits, without running site JS."""
import json
import os
from urllib.parse import urljoin, urlparse
from urllib.robotparser import RobotFileParser
from xml.etree import ElementTree

from playwright.sync_api import sync_playwright
from probe import url
from study_pages import check_article, studies

ORIGIN = "https://ymrohit.com/"
PAGES = ["", "cv/", "offline/", *("work/" + project + "/" for project in studies)]
CANONICAL = {ORIGIN + path for path in PAGES}


def fetch(ctx, path, types):
    endpoint = urljoin(url, path)
    response = ctx.request.get(endpoint, timeout=30000, max_redirects=0)
    assert response.status == 200, (endpoint, response.status)
    assert response.headers["content-type"].split(";")[0] in types, endpoint
    return response.text()


def crawl(browser):
    ctx = browser.new_context(java_script_enabled=False, service_workers="block")
    policy = fetch(ctx, "robots.txt", {"text/plain"})
    assert "<html" not in policy.lower() and "<!doctype" not in policy.lower()
    rules = RobotFileParser()
    rules.parse(policy.splitlines())
    assert rules.site_maps() == [ORIGIN + "sitemap.xml"]
    xml = fetch(ctx, "sitemap.xml", {"text/xml", "application/xml"})
    root = ElementTree.fromstring(xml)
    ns = "{http://www.sitemaps.org/schemas/sitemap/0.9}"
    assert root.tag == ns + "urlset"
    urls = [row.findtext(ns + "loc") for row in root.findall(ns + "url")]
    assert len(urls) == len(CANONICAL) and set(urls) == CANONICAL
    print("robots.txt and sitemap.xml passed for", len(urls), "pages")

    page = ctx.new_page()
    unexpected = []
    page.on("request", lambda r: unexpected.append(r.url)
            if r.resource_type in {"fetch", "xhr", "script"} else None)
    for path in PAGES:
        canonical = ORIGIN + path
        for bot in ("OAI-SearchBot", "Googlebot", "bingbot", "PerplexityBot"):
            assert rules.can_fetch(bot, canonical), (bot, canonical)
        assert not rules.can_fetch("GPTBot", canonical)
        target = urljoin(url, path)
        response = page.goto(target, wait_until="load", timeout=30000)
        assert response.status == 200 and page.url == target, (page.url, response.status)
        assert "text/html" in response.headers["content-type"]
        directives = [response.headers.get("x-robots-tag", "")]
        directives += page.locator("meta[name=robots],meta[name=googlebot]").evaluate_all(
            "tags => tags.map(t=>t.content)")
        for rule in directives:
            assert not {"noindex","nosnippet","none"}.intersection(rule.lower().replace(",", " ").split())
        assert page.locator('link[rel="canonical"]').get_attribute("href") == canonical
        assert page.locator('meta[property="og:url"]').get_attribute("content") == canonical
        data = json.loads(page.locator('head script[type="application/ld+json"]').text_content())
        nodes = {n["@id"]: n for n in data["@graph"]}
        author = nodes[nodes[canonical]["author"]["@id"]]
        assert author["name"] in page.locator("body").inner_text()
        if path.startswith("work/"):
            check_article(page)
        else:
            # A no-script reader must be able to find the studies from the CV as well.
            links = page.locator(".paper a").evaluate_all("anchors => anchors.map(a=>a.pathname)")
            assert set(urlparse(u).path for u in urls if "/work/" in u) <= set(links)
            assert "19 merged" in page.locator(".paper-award").inner_text()
        print("Readable", canonical)
    assert not unexpected, unexpected
    ctx.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROME", "/usr/bin/google-chrome"))
        crawl(browser)
        browser.close()

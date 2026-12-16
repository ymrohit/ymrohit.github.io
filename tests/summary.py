"""Public fallback, native print and layout stability on the production build."""

from hashlib import sha256
from pathlib import Path
from playwright.sync_api import sync_playwright
from probe import url
import os
import shutil
import subprocess


pdf = Path("public/rohit-yelukati-mahendra-cv.pdf")
pdf_url = f"/{pdf.name}?v={sha256(pdf.read_bytes()).hexdigest()[:12]}"


def check_contact(page):
    link = page.locator('.paper-contact a[href^="mailto:"]')
    assert link.count() == 1 and link.is_visible()
    assert link.get_attribute("href") == "mailto:" + link.inner_text().strip()
    assert page.locator(".cv-tools a[download]").get_attribute("href") == pdf_url


def check(page, label):
    path = Path(".training") / (label + ".pdf")
    path.parent.mkdir(exist_ok=True)
    page.pdf(path=str(path), format="A4" if "a4" in label else "Letter", print_background=True)
    if shutil.which("pdftotext"):
        output = subprocess.check_output(["pdftotext", str(path), "-"]).decode()
        text = " ".join(output.split())
        assert all(
            token in text
            for token in [
                "Rohit Yelukati Mahendra",
                "Developer",
                "Anthology",
                "Casual Researcher",
                "Education",
                "KernelSmith",
                "Halo",
                "Docathon",
            ]
        ), text[:400]
        assert "private-marker" not in text and "Local AI" not in text
        pages = [" ".join(p.split()) for p in output.split("\f") if p.strip()]
        assert len(pages) == 2, [(p[:50], p[-50:]) for p in pages]
        first, second = pages
        assert all(t in first for t in ("Dax", "NHS Specials", "Anthology", "Casual Researcher", "Technical skills"))
        assert all(t in second for t in ("Halo", "Crucible Studio", "NeurIPS", "Kernel Mint", "ICML", "Education"))
        assert "Education" not in first and "Technical skills" not in second
        assert all(
            x in text
            for x in [
                "BTech",
                "MSc",
                "57.74%",
                "69 kernels",
                "Python / AI Developer",
                "SQL Server",
                "Triton",
            ]
        )
        print(label, len(output), "characters, two public pages")


with sync_playwright() as pw:
    browser = pw.chromium.launch(
        headless=True, executable_path=os.getenv("CHROME", "/usr/bin/google-chrome")
    )
    p = browser.new_page(java_script_enabled=False, viewport={"width": 1350, "height": 920})
    responses = []
    p.on("request", lambda r: responses.append(r.url))
    p.goto(url)
    assert p.locator(".paper article").count() == 4
    assert p.locator(".paper-project a").count() == 7
    assert p.locator("#writing a").count() >= 2
    assert not any("/v3/" in src for src in responses)
    check_contact(p)
    check(p, "nojs-a4")
    p.set_viewport_size({"width": 320, "height": 820})
    assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
    p.locator("#halo a").click()
    assert p.locator(".study").count() == 1
    p.goto(url.rstrip("/") + "/cv/")
    check_contact(p)
    assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
    check(p, "cv-nojs-a4")
    check(p, "cv-nojs-letter")
    with p.expect_download() as download:
        p.locator(".cv-tools a[download]").click()
    assert download.value.suggested_filename == pdf.name
    assert download.value.path().read_bytes() == pdf.read_bytes()
    print("Versioned download matches the approved PDF without JavaScript")
    p.goto(url)
    check(p, "nojs-letter")
    p.close()
    p = browser.new_page(viewport={"width": 1430, "height": 900}, reduced_motion="reduce")
    p.add_init_script("""
      window.shifts=[];
      new PerformanceObserver(list=>list.getEntries().forEach(e=>{
        if(!e.hadRecentInput) shifts.push(e.value)
      })).observe({type:"layout-shift",buffered:true});
    """)
    p.goto(url)
    p.wait_for_selector(".router-state.ready", timeout=60000)
    print("Entry layout shifts", p.evaluate("shifts"))
    assert p.locator(".identity-nav .public-cv").inner_text().strip()=="View CV"
    assert p.locator(".identity-nav .public-cv").get_attribute("href") == pdf_url
    field = p.locator("#profile-prompt")
    field.fill("What are your strengths?")
    field.press("Enter")
    p.wait_for_selector(".claim")
    field.fill("private-marker")
    for label in ["after-a4", "after-letter"]:
        check(p, label)
        assert field.input_value() == "private-marker"
        assert not p.locator(".paper").count()
    browser.close()

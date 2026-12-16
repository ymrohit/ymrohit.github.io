"""Regenerate the public A4 document offline. Hosting builds check the artifact hashes."""

from pathlib import Path
import os
import re
import subprocess
from playwright.sync_api import sync_playwright

source = ["node", "scripts/public-cv.mjs"]
html = subprocess.check_output([*source, "--html"]).decode()
with sync_playwright() as pw:
    browser = pw.chromium.launch(
        headless=True, executable_path=os.getenv("CHROME", "/usr/bin/google-chrome")
    )
    page = browser.new_page(offline=True, reduced_motion="reduce")
    page.emulate_media(media="print")
    page.set_content(html)
    page.evaluate("document.fonts.ready")
    assert page.evaluate("document.fonts.check('14px Manrope')")
    assert page.locator(".paper article").count() == 4
    links = page.locator("a:visible").evaluate_all("links=>links.map(link=>link.href)")
    assert all(link.startswith(("https://", "mailto:")) for link in links)
    pdf = page.pdf(format="A4", tagged=True, outline=True, print_background=True)
    browser.close()


# A length-preserving replacement leaves cross-reference offsets valid.
# Remove local software and platform details from the document properties.
def metadata(match):
    key = match.group(1)
    value = b"ymrohit.com"
    return (b"/" + key + b" (" + value + b")").ljust(len(match.group()))


pdf = re.sub(rb"/(Creator|Producer) \([^\n]*\)", metadata, pdf)
pdf = re.sub(rb"/(?:CreationDate|ModDate) \([^\n]*\)", lambda m: b" " * len(m[0]), pdf)
info = subprocess.check_output(["pdfinfo", "-"], input=pdf).decode()
assert re.search(r"Pages:\s+2\b", info), info
assert re.search(r"Tagged:\s+yes", info)
output = subprocess.check_output(["pdftotext", "-", "-"], input=pdf).decode()
first, second = [" ".join(p.split()) for p in output.split("\f") if p.strip()]
for value in (
    "Rohit Yelukati Mahendra", "Python / AI Developer", "Python Developer",
    "ML Engineer", "Anthology", "Casual Researcher", "Docathon", "PharmaOCR",
    "Dax", "NHS Specials", "Technical skills", "SQL Server", "Triton",
):
    assert value in first, value
for value in (
    "OUROBOROS KernelSmith", "Halo", "Crucible Studio", "Profile Reasoner v3",
    "OpenSceneSense", "NeurIPS", "57.74%", "ICML", "Build Small", "ExecuTorch",
    "AutoGPT", "Education", "DREAMER", "MSc", "BTech",
):
    assert value in second, value
assert "Education" not in first and "Technical skills" not in second
assert len(set(links)) >= 20
for link in links:
    assert link.encode() in pdf, link
for token in [
    b"localhost",
    b"file://",
    b"127.0.0.1",
    b"/home/",
    b"HeadlessChrome",
    b"private-marker",
]:
    assert token not in pdf
Path("public/rohit-yelukati-mahendra-cv.pdf").write_bytes(pdf)
Path("scripts/cv-release.json").write_bytes(subprocess.check_output([*source, "--hashes"]))
print("Two public pages,", len(links), "links,", len(pdf), "bytes")

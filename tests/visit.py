"""Exercise all local demos and deep links on a built site."""
from playwright.sync_api import sync_playwright
from probe import url
from pathlib import Path
import os

with sync_playwright() as pw:
    browser = pw.chromium.launch(headless=True, executable_path=os.getenv("CHROME","/usr/bin/google-chrome"))
    p = browser.new_page(viewport={"width": 1280, "height": 900}, reduced_motion="reduce")
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.goto(url, wait_until="domcontentloaded")
    p.wait_for_selector(".router-state.ready",timeout=60000)
    p.set_default_timeout(12000)
    p.evaluate("document.fonts.ready")
    p.context.set_offline(True)
    network = []
    p.on("request",lambda req: network.append(req.url))
    def click(text):
        p.get_by_role("button",name=text,exact=True).first.click()

    def snap(section,name):
        p.locator(section).first.evaluate('n=>n.scrollIntoView({block:"start"})')
        p.screenshot(path="screenshots/"+name+".png")

    snap("#lab","lab")
    for i,(real,edited) in enumerate([("57.74","82.51"),("69","153"),("47","99")]):
        p.locator(".experiment select").select_option(str(i))
        p.locator('input[aria-label="Test value"]').fill(edited)
        click("Run both answers")
        before,after = [p.locator(".comparison > div").nth(j) for j in range(2)]
        assert real in before.inner_text()
        assert edited in after.inner_text(), after.inner_text()
        p.locator(".experiment .check input").check()
        click("Run both answers")
        assert real not in after.inner_text() and edited not in after.inner_text()
        print(i,"removed:",after.inner_text()[:105])
    click("Reset experiment")
    q = p.locator("#profile-prompt")
    q.fill("How many points did he score at PyTorch Docathon?")
    q.press("Enter")
    assert "47 points" in p.locator(".claim").first.inner_text()
    p.locator(".trace summary").click()
    assert p.locator(".trace > div").count()==4 and "NaN" not in p.locator(".trace").inner_text()
    click("Clear context")
    click("Compare a job")
    ta = p.locator("textarea")
    ta.fill("Build Django web applications\nMust have production Kafka and Flink experience.\nDo you have an Azure Solutions Architect certification?")
    click("Find evidence")
    p.wait_for_selector(".experiment article")
    assert p.locator(".experiment article").count()==3
    assert "azure, solutions, architect" in p.locator(".experiment article").nth(2).inner_text()
    assert "No supporting record" in p.locator(".experiment article").nth(1).inner_text()
    assert "No direct wording" in p.locator(".experiment article").nth(2).inner_text()
    click("Clear description")
    assert not ta.input_value() and not p.locator(".experiment article").count()
    ta.fill("One line\n"*13)
    assert p.get_by_role("button",name="Find evidence").is_disabled()
    click("Clear description")
    next_link = p.locator(".next-title").first
    initial = next_link.inner_text()
    click("More about vision")
    assert next_link.inner_text()!=initial and "Gemma" in next_link.inner_text()
    click("Reset weights")
    p.locator(".bench select").select_option("1")
    assert next_link.inner_text()!=initial
    assert "137.8" in p.locator(".bench").inner_text()
    snap("#learning","learning")
    click("KernelSmith")
    assert "2.0381" in p.locator(".bench").inner_text()
    assert p.locator(".kernel-chart i").count()==69
    snap("#benchmarks","bench")
    p.locator(".bench select").select_option("68")
    assert "1.1132" in p.locator(".bench").inner_text()
    p.locator(".adapt summary").first.click()
    assert p.locator(".adapt li").first.is_visible()
    click("Reset suggestions")
    assert next_link.inner_text()==initial
    click("Suggest another")
    assert next_link.inner_text()!=initial
    click("Turn off")
    p.locator(".work-row").nth(2).click()
    assert next_link.inner_text()==initial
    click("Turn on")
    p.locator(".work-row").nth(3).click()
    assert next_link.inner_text()!=initial
    click("ICML")
    click("Show all 15 results ↓")
    assert p.locator(".catalog a").count()==15
    click("All")
    click("Show all 32 results ↓")
    assert p.locator(".catalog a").count()==32
    p.locator(".filters input").fill("referee")
    assert p.locator(".catalog a").count()==1
    p.locator(".filters input").fill("")
    snap("#writing","writing")
    for width in [390,320]:
        p.set_viewport_size({"width":width,"height":844})
        snap("#content","fresh-phone"+str(width))
        snap("#benchmarks","bench"+str(width))
        assert p.evaluate("document.documentElement.scrollWidth<=window.innerWidth")
        click("Menu")
        p.locator("#primary a").first.click()
        assert not p.locator("#primary").is_visible()
    assert not errors, errors
    assert not network, network
    print("No network requests during offline experiments")
    p.context.set_offline(False)
    for file in Path("dist/client/work").glob("*/index.html"):
        path="work/"+file.parent.name+"/"
        r=p.goto(url.rstrip("/")+"/"+path)
        assert r.ok and p.locator(".study article").count()==1,path
        assert p.locator('link[rel="canonical"]').get_attribute('href')=="https://ymrohit.com/"+path
        assert p.evaluate("document.documentElement.scrollWidth<=window.innerWidth"),path
        print(path, p.title())
    assert not errors,errors
    browser.close()

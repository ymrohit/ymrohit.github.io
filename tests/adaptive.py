"""Browser checks for behaviour alone, followed by questions and opt-out."""
from playwright.sync_api import sync_playwright
from probe import url
import os

with sync_playwright() as pw:
    b = pw.chromium.launch(headless=True,executable_path=os.getenv("CHROME","/usr/bin/google-chrome"))
    p = b.new_page(viewport={"width":1360,"height":870},reduced_motion="reduce")
    errors=[]
    p.on("pageerror",lambda e:errors.append(str(e)))
    p.goto(url)
    p.wait_for_selector(".router-state.ready",timeout=60000)
    p.set_default_timeout(8000)
    p.context.set_offline(True)
    calls=[]
    p.on("request",lambda r:calls.append(r.url))
    p.mouse.move(1,1)
    def focus(selector):
        p.locator(selector).evaluate('n=>scrollBy(0,n.getBoundingClientRect().top+n.offsetHeight/2-innerHeight*.43)')
    def read():
        return p.locator(".catalog a").first.get_attribute("href")
    def study():
        return p.locator("aside .proof").get_attribute("data-study")
    def button(name):
        p.get_by_role("button",name=name,exact=True).first.click()
    initial=read()
    focus("#neurips")
    p.wait_for_timeout(500)
    assert study()=="neurips" and read()==initial
    focus("#halo")
    p.wait_for_timeout(2500)
    assert study()=="halo" and read()!=initial and "halo-" in read(), read()
    print("Dwell without clicks",read())
    p.locator("#neurips").evaluate('n=>n.scrollIntoView({block:"center"})')
    p.wait_for_timeout(2500)
    assert study()=="neurips",study()
    assert "neurips" in read(),read()
    print("Interest change",read())
    focus("#writing")
    before=p.locator(".catalog a").all_text_contents()
    p.wait_for_timeout(2300)
    assert before==p.locator(".catalog a").all_text_contents()
    p.evaluate("scrollTo(0,0)")
    p.wait_for_timeout(300)
    p.locator("#learning").click()
    button("Reset this visit")
    assert read()==initial
    button("Turn off")
    button("Close")
    focus("#halo")
    p.wait_for_timeout(2400)
    assert read()==initial and p.locator(".margin .wait-feature").count()==1
    assert not p.locator(".proof:not(.wait-feature)").count()
    p.locator("#halo .work-row").click()
    assert study()=="halo"
    p.locator("#learning").click()
    button("Turn on")
    button("Close")
    def ask(q):
        field=p.locator("#profile-prompt")
        field.fill(q)
        field.press("Enter")
        p.wait_for_selector(".profile-answer")
        p.wait_for_timeout(350)
    field=p.locator("#profile-prompt")
    field.fill("How much memory did the long Inkling run save?")
    p.wait_for_selector(".preview-note")
    assert study()=="halo" and not p.locator(".profile-answer").count()
    field.fill("")
    assert read()==initial
    for q,expected in [("How much memory did the long Inkling run save?","Inkling Mini"),
                       ("What was the cost of saving memory on GPT-OSS?","GPT-OSS"),
                       ("How did Mistral tokenization change?","Mistral Small 4")]:
        ask(q)
        assert study()=="halo"
        assert p.locator(".proof option:checked").inner_text()==expected,(p.locator(".proof").inner_text()[:220],p.locator(".profile-answer").inner_text()[:220])
        assert p.locator(".work-item").first.get_attribute("id")=="halo"
        print(q,expected)
        button("Clear context")
    ask("What did the ORCA experiment find?")
    assert study()=="neurips" and "ORCA" in p.locator(".proof").inner_text()
    button("Clear context")
    ask("Has Rohit deployed Kubernetes clusters at scale?")
    assert not p.locator(".proof").count()
    button("Clear context")
    p.locator("#learning").click()
    button("Reset this visit")
    button("Close")
    original = p.locator("#xeal-ai dt").all_text_contents()
    assert original[0] == "AI in daily operations"
    ask("How did you validate NHS reporting?")
    assert p.locator('.claim a[href="#xeal-ai"]').count()
    assert p.locator('.role-summary a[href="#xeal-ai"]').count()
    changed = p.locator("#xeal-ai dt").all_text_contents()
    print("Experience before and after reading about NHS reporting", original, changed)
    assert changed[0] == "Quality and compliance", changed
    p.locator('.role-summary a').click()
    p.wait_for_timeout(2450)
    assert p.locator("#xeal-ai dt").all_text_contents() == changed
    assert 0 <= p.locator("#xeal-ai").bounding_box()["y"] < 140
    button("Clear context")
    p.set_viewport_size({"width":390,"height":844})
    p.wait_for_timeout(300)
    focus("#neurips")
    p.wait_for_timeout(2450)
    assert p.locator("#neurips .mobile-recommend").inner_text().strip(),p.locator("#neurips").inner_text()
    assert p.evaluate("document.documentElement.scrollWidth===innerWidth")
    assert not calls,calls
    assert not errors,errors
    print("Automatic browsing, opt-out, mobile behaviour and offline privacy passed")
    b.close()

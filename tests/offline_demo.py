"""Exercise the public demo as a visitor would. No model output is mocked."""

from urllib.parse import urljoin
import os
from playwright.sync_api import sync_playwright, expect
from probe import url

DEMO = urljoin(url, "offline/")
PUBLIC = "https://ymrohit.com/offline/"
QUESTION = "How much memory did Halo save?"
FOLLOW = "Was it faster?"


def exercise(browser, width):
    phone = width < 600
    ctx = browser.new_context(viewport={"width": width, "height": 860},
                              has_touch=phone, is_mobile=phone, service_workers="block",
                              reduced_motion="reduce" if width == 320 else "no-preference")
    # Observe the outbound payload without opening any external apps.
    ctx.add_init_script("""
        window.shares=[];
        window.copies=[];
        window.method = "native";
        Object.defineProperty(navigator,"share",{get:()=>window.method==="copy" ? undefined : async data=>{
          if (window.method==="cancel") throw new DOMException("Dismissed", "AbortError");
          if (window.method==="denied") throw new DOMException("Denied", "NotAllowedError");
          window.shares.push(data);
        }});
        Object.defineProperty(navigator,"clipboard",{get:()=>({writeText:async text=>{
          if (window.method==="denied") throw new Error("Denied");
          window.copies.push(text);
        }})});
    """)
    page=ctx.new_page()
    page.set_default_timeout(8000)
    errors, later=[], []
    page.on("pageerror",lambda error: errors.append(str(error)))
    page.on("console",lambda msg: errors.append(msg.text) if msg.type=="error" else None)
    page.goto(DEMO+"?ref=private", wait_until="domcontentloaded",timeout=60000)
    page.wait_for_selector(".router-state.ready",timeout=90000)
    page.evaluate("document.fonts.ready")
    status=page.locator(".demo-status")
    expect(status).to_have_text("Ready to go offline")
    if not phone:
        expect(page.locator(".demo-proof h2")).to_contain_text("108 public records")
        assert page.locator(".demo-proof circle").count()==109
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    # Check the card separately. The interactive page must never fetch it.
    if width==1440:
        assert not page.evaluate("performance.getEntriesByType('resource').some(r=>r.name.endsWith('interview-offline.jpg'))")
        assert page.evaluate("""async ()=>{
          const image = new Image();
          image.src = new URL(document.querySelector('meta[property="og:image"]').content).pathname;
          await image.decode();
          return [image.naturalWidth,image.naturalHeight]
        }""")==[1200,627]
    ctx.on("request",lambda req: later.append(req.url))
    ctx.set_offline(True)
    expect(status).to_have_text("Browser offline")
    assert page.evaluate("!navigator.onLine")
    starter=page.locator(".prompt-starters button")
    if phone:
        starter.tap()
    else:
        starter.click()
    expect(page.locator("h1")).to_have_text(QUESTION)
    answer=page.locator(".claim").first
    expect(answer).to_contain_text("57.74%")
    field=page.locator("#profile-prompt")
    field.fill(FOLLOW)
    field.press("Enter")
    expect(page.locator("h1")).to_have_text(FOLLOW)
    for piece in ("3.05%","1.51%"):
        expect(answer).to_contain_text(piece)
    expect(status).to_have_text("Browser offline")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    share=page.locator(".share-demo")
    field.fill("Private text in an unsent question")
    for mode in ("native","cancel","copy","denied"):
        page.evaluate("mode=>window.method=mode",mode)
        share.click()
        if mode=="native":
            assert page.evaluate("window.shares")==[dict(title="Interview my CV offline | Rohit Yelukati Mahendra",url=PUBLIC)]
        if mode=="cancel":
            assert page.evaluate("window.copies")==[]
        if mode=="copy":
            expect(share).to_contain_text("Link copied")
        if mode=="denied":
            manual=page.get_by_label("Copy this public link")
            expect(manual).to_have_value(PUBLIC)
            expect(manual).to_be_focused()
            manual.press("Escape")
            expect(share).to_be_focused()
    assert page.evaluate("window.copies")==[PUBLIC]
    assert len(page.evaluate("window.shares"))==1
    field.fill("")
    page.locator(".study-directory a").first.click()
    expect(page.locator(".offline-notice")).to_contain_text("Reconnect")
    assert page.url.startswith(DEMO)
    page.get_by_label("Dismiss link notice").click()
    page.get_by_label("Previous answer").first.click()
    expect(page.locator("h1")).to_have_text(QUESTION)
    page.get_by_label("Next answer").first.click()
    expect(page.locator("h1")).to_have_text(FOLLOW)
    assert not later and not errors,(later,errors)
    ctx.set_offline(False)
    expect(status).to_have_text("Ready to go offline")
    expect(answer).to_contain_text("1.51%")
    assert not later and not errors,(later,errors)
    print("Offline and back online",width,"real follow-up, share privacy, history, links, no traffic")
    ctx.close()


def retry(browser):
    ctx=browser.new_context(service_workers="block")
    page=ctx.new_page()
    # Delay the reader, then cut the connection before any model can report ready.
    pending=[]
    ctx.route("**/profile-worker.js*",lambda route: pending.append(route))
    page.goto(DEMO,wait_until="domcontentloaded",timeout=60000)
    page.wait_for_selector(".router-state.loading",timeout=20000)
    page.wait_for_timeout(250)
    assert pending
    expect(page.locator(".demo-status")).to_have_text("Stay online to load")
    ctx.set_offline(True)
    for route in pending:
        route.abort("internetdisconnected")
    ctx.unroute("**/profile-worker.js*")
    expect(page.locator(".demo-status")).to_have_text("Check connection")
    page.wait_for_selector(".router-state.error")
    ctx.set_offline(False)
    page.get_by_role("button",name="Retry",exact=True).click()
    page.wait_for_selector(".router-state.ready",timeout=90000)
    expect(page.locator(".demo-status")).to_have_text("Ready to go offline")
    print("Recovered from an early disconnect")
    ctx.close()


if __name__=="__main__":
    with sync_playwright() as pw:
        b=pw.chromium.launch(executable_path=os.getenv("CHROME","/usr/bin/google-chrome"))
        retry(b)
        for width in (390,1440,320):
            exercise(b,width)
        b.close()

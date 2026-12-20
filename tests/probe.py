from playwright.sync_api import sync_playwright
import json, sys, time, os
from pathlib import Path

url = os.getenv("PROFILE_URL", "http://127.0.0.1:4187/")


def probe(p, cases, verbose=False):
    start = time.perf_counter()
    p.add_init_script(
        """window.events=[];window.Worker=class extends Worker{constructor(...args){super(...args);if(String(args[0]).includes('profile-worker')){window.w=this;this.addEventListener('message',e=>window.events.push(e.data));this.addEventListener('error',e=>window.events.push({type:'error',error:e.message}))}}}"""
    )
    p.goto(url, wait_until="domcontentloaded", timeout=30000)
    p.wait_for_function("events.some(e=>['ready','error'].includes(e.type))", timeout=45000)
    last = p.evaluate("events.at(-1)")
    print("startup", round(time.perf_counter() - start, 2), last)
    assert last["type"] == "ready", last
    requests = []
    p.context.on("request", lambda req: requests.append(req.url))
    out = []
    for i, (goal, text, *prior) in enumerate(cases):
        a = p.evaluate(
            """msg=>new Promise((resolve,reject)=>{const fn=({data})=>{if(data.id===msg.id && ['answered','error'].includes(data.type)){w.removeEventListener('message',fn);resolve(data)}};w.addEventListener('message',fn);w.postMessage(msg);setTimeout(()=>reject('timeout'),12000)})""",
            dict(type="ask", id=2000 + i, question=text, priorIds=" ".join(prior).split()),
        )
        assert a["type"] == "answered", a
        pred = [d["id"] for d in a["sources"]]
        ok = set(pred or ["-"]) == set(goal.split())
        out.append(
            dict(
                q=text,
                expected=goal,
                predicted=pred,
                correct=ok,
                action=a.get("action"),
                latency=a["latencyMs"],
                answer=a["answer"],
            )
        )
        if verbose or not ok:
            print(i + 1, "+" if ok else "!", pred, text[:72])
    print(
        "exact",
        sum(r["correct"] for r in out),
        "/",
        len(out),
        "median",
        sorted(r["latency"] for r in out)[len(out) // 2],
        "ms",
        "requests",
        requests,
    )
    assert not requests
    return out


def read(f):
    return [l.split("|") for l in Path(f).read_text().splitlines() if l.strip()]


if __name__ == "__main__":
    with sync_playwright() as pw:
        b = pw.chromium.launch(
            headless=True, executable_path=os.getenv("CHROME", "/usr/bin/google-chrome")
        )
        p = b.new_page()
        p.on("pageerror", lambda e: print("PAGE ERROR", e))
        p.on(
            "console",
            lambda m: print("console", m.text[:180]) if m.type == "error" else None,
        )
        out = probe(p, read(sys.argv[1]))
        if len(sys.argv) > 2:
            Path(sys.argv[2]).write_text(json.dumps(out, indent=2))
        b.close()

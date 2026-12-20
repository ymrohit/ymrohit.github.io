"""Cold first answers in an isolated Chrome phone layout with a single shared link.

Each request adds 80ms before the first byte. A single clock releases all
bodies, including the independent Web Worker's, in 16 KiB blocks. We charge
uncompressed bytes by default. --sizes can replay measured compression from
tests/download.py if and only if the current file hashes still match.
"""

import argparse
from hashlib import sha256
import json
import mimetypes
import os
from pathlib import Path
from threading import Lock, Thread
import time
from urllib.parse import urlsplit
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from playwright.sync_api import sync_playwright


class Budget:
    def __init__(self, rate):
        self.lock = Lock()
        self.rate = rate
        self.watermark = 0
        self.transferred = 0

    def charge(self, n):
        with self.lock:
            target = max(time.monotonic(), self.watermark) + n * 8e-6 / self.rate
            self.watermark = target
        time.sleep(max(0, target - time.monotonic()))
        with self.lock:
            self.transferred += n


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        key = urlsplit(self.path).path
        if key not in self.server.assets:
            self.send_error(404)
            return
        time.sleep(0.08)
        data = self.server.assets[key]
        cost = self.server.sizes.get(key, len(data))
        self.send_response(200)
        kind = (
            "text/html"
            if key == "/"
            else "text/javascript"
            if key.endswith((".mjs", ".js"))
            else mimetypes.guess_type(key)[0]
        )
        self.send_header("Content-Type", kind or "application/octet-stream")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        try:
            for i in range(0, len(data), 16384):
                part = data[i : i + 16384]
                self.server.budget.charge(len(part) * cost / len(data))
                self.wfile.write(part)
        except (ConnectionError, BrokenPipeError):
            pass


def check(browser, rate, question, expected, assets, sizes):
    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    server.daemon_threads = True
    server.assets = assets
    server.sizes = sizes
    server.budget = Budget(rate)
    url = "http://127.0.0.1:" + str(server.server_address[1]) + "/"
    Thread(target=server.serve_forever, kwargs={"poll_interval": 0.02}, daemon=True).start()
    ctx = browser.new_context(
        viewport={"width": 390, "height": 844},
        is_mobile=True,
        has_touch=True,
        service_workers="block",
        locale="en-GB",
        reduced_motion="reduce",
    )
    p = ctx.new_page()
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    ctx.on("request", lambda r: errors.append(r.url) if not r.url.startswith(url) else None)
    # Inspect the exact response used by the UI. We time the rendered result,
    # not the worker event, and discard the page after each prompt.
    p.add_init_script("""window.timing={}; window.readings=[];
       window.Worker=class extends Worker {
          constructor(...args){
            super(...args);
            this.addEventListener("message",({data:d})=>{
              if(d.type==="quick-ready")timing.quickReady=performance.now();
              if(d.type==="answered")readings.push({ids:d.sources?.map(x=>x.id),action:d.action,early:d.early,deferred:d.deferred});
            });
          }
       };
       document.addEventListener("submit",()=>timing.submit=performance.now(),true);
       const frame=()=>{
         for(const [key,sel] of Object.entries({intro:".hero h1",feedback:".queued,.profile-answer",ready:".router-state.ready",answer:".profile-answer"})){
           const node=document.querySelector(sel);
           if(!timing[key] && node?.getBoundingClientRect().height)timing[key]=performance.now();
         }
         if(!timing.answer) requestAnimationFrame(frame);
       };
       requestAnimationFrame(frame);
    """)
    try:
        p.goto(url, wait_until="commit", timeout=20000)
        p.wait_for_function(
            "performance.now()>=2000 && !!document.querySelector('.router-state:not(.idle)')",
            timeout=25000,
        )
        q = p.locator("#profile-prompt")
        q.fill(question)
        q.press("Enter")
        cutoff = {10: 2000, 5: 3000}[rate]
        p.wait_for_function(
            """ms=>timing.answer || performance.now()>timing.submit+ms+200""",
            arg=cutoff,
            timeout=10000,
        )
        timing, readings = p.evaluate("[timing,readings]")
        assert not errors and "feedback" in timing and "submit" in timing, (
            question,
            errors,
            timing,
        )
        result = next((r for r in readings if r.get("early")), None)
        got = " ".join(sorted(result.get("ids", []))) or result.get("action") if result else None
        exact = got is not None and got == " ".join(sorted(expected.split()))
        delay = round(timing["answer"] - timing["submit"]) if "answer" in timing else None
        feedback = round(timing["feedback"] - timing["submit"])
        ok = bool(delay is not None and delay <= cutoff and exact)
        print(rate, expected, got, "ms", delay, "feedback", feedback, "met", ok, flush=True)
        return dict(
            rate=rate,
            question=question,
            expected=expected,
            received=got,
            exact=exact,
            ok=ok,
            delayMs=delay,
            feedbackMs=feedback,
            timing=timing,
            partialBytes=round(server.budget.transferred),
        )
    finally:
        ctx.close()
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--sizes", type=Path)
    parser.add_argument("--save", type=Path)
    parser.add_argument("--rate", type=int, choices=[5, 10], action="append")
    args = parser.parse_args()
    root = Path("dist/client")
    assets = {
        "/" + p.relative_to(root).as_posix(): p.read_bytes() for p in root.rglob("*") if p.is_file()
    }
    assets["/"] = assets["/index.html"]
    sizes = {}
    if args.sizes:
        report = next(
            row
            for row in json.loads(args.sizes.read_text())
            if row["url"] == "https://ymrohit.com/"
        )
        sizes = {
            r["path"]: r["headers"] + r["encoded"]
            for r in report["files"]
            if r["path"] in assets and sha256(assets[r["path"]]).hexdigest() == r.get("sha256")
        }
    cases = [line.split("|") for line in Path("tests/cold-goals.txt").read_text().splitlines()]
    assert len(cases) == 20
    runs = []
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=os.getenv("CHROME", "/usr/bin/google-chrome"))
        for rate in args.rate or [10, 5]:
            group = []
            for expected, q in cases:
                trial = check(b, rate, q, expected, assets, sizes)
                runs.append(trial)
                group.append(trial)
                if args.save:
                    args.save.write_text(
                        json.dumps(dict(chrome=b.version, sizes=sizes, runs=runs), indent=2)
                    )
            print("within budget", rate, sum(r["ok"] for r in group), "/", len(group))
        b.close()
    for rate in {r["rate"] for r in runs}:
        assert sum(r["ok"] for r in runs if r["rate"] == rate) >= 18, rate
    assert all(r["received"] is None or r["exact"] for r in runs)
    assert max(r["feedbackMs"] for r in runs) <= 200

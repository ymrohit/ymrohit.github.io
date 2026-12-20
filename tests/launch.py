"""Replay historical site builds in Chrome, each with its own released worker.

Point --sites at a directory containing <short commit>/index.html for each
snapshot. Use --current-url instead to check just the current site against
the recorded sources. Never feed the expected topic or a corrected answer
into the next request. Only source identifiers enter the saved report.
"""

import argparse
from contextlib import contextmanager
from functools import partial
from hashlib import sha256
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import threading
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

# The protocol is determined by each revision's src/App.jsx.
VERSIONS = [
    ("3c435dd8f7f8f2f0cff0acc16faecb22961c6305", "Launch", "text"),
    ("af0d40fad0fa7e67fd6e1318d5ea6a193d1a9327", "August update", "text"),
    ("0c1619aca3edd73395914b8fc996f2ecae03276a", "First V3", "prior"),
    ("145a913135ee2d05f7a15b26dab7b1e5abc5d68a", "New planners", "prior"),
    ("05560602e73a4241d2d4b663b53363706ce22d41", "Conversation history", "turns"),
    ("94e9a515ab113563ee11250d8fe03f407158f816", "Early reader", "questions"),
    ("735d5b8a60b18ac57f05fb19d903266f2f223b9d", "List reader", "questions"),
    ("dcda6a9a8c355619fa217455d5d9a15a65f5b184", "Current", "thread"),
]
QUESTIONS = Path("tests/launch.txt")
KEY = Path("tests/launch-topics.json")
REPORT = Path("ml/launch-results.json")
RESERVE = (
    "eab14702bd756d1605c5c0210d66dc124bd4bb4fc3da8d6140ac41d7bf4a8399",
    "e6565b7af759e530cca7a84da86c88dc08c6a88fd26bfb58d79e49ea9b0b912d",
)


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


@contextmanager
def serve(directory):
    assert (directory / "index.html").is_file(), directory
    handler = partial(Handler, directory=str(directory))
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f"http://127.0.0.1:{server.server_port}/"
        finally:
            server.shutdown()
            thread.join()


def exchange(message, reply):
    """Only the state available to the visitor. No expected record or answer."""
    row = dict(id=message["id"], question=message["question"],
               sources=[s["id"] for s in reply["sources"]])
    if reply.get("clarify"):
        row["pending"] = [r["id"] for r in reply["clarify"]]
    for key in ("resolved", "unverified", "taskId"):
        if reply.get(key) is not None:
            row[key] = reply[key]
    return row


def context(protocol, previous):
    last = previous[-1] if previous else None
    fields = {"priorIds": last["sources"] if last else []}
    if protocol == "text":
        fields["history"] = (
            f"Earlier question: {last['question'][:120]} Earlier answer: {last['answer'][:260]}"
            if last else ""
        )
    elif protocol == "thread":
        fields["history"] = [{k: v for k, v in row.items() if k != "answer"} for row in previous[-8:]]
    elif protocol in ("turns", "questions"):
        keys = ("id", "sources", "question") if protocol == "questions" else ("id", "sources")
        fields["history"] = [{k: r[k] for k in keys} for r in previous[-8:]]
    return fields


def load_worker(page, url):
    files = {}
    raw = {}

    # DevTools re-encodes text/plain as Windows-1252 if a static server omits
    # the charset. Fingerprint the bytes delivered to fetch(), before decoding.
    def capture_text(route):
        response = route.fetch()
        raw[urlparse(response.url).path] = response.body()
        route.fulfill(response=response)

    page.route("**/v3/vocab.txt*", capture_text)

    def capture(response):
        path = urlparse(response.url).path
        if path.startswith(("/v3/", "/models/profile-reasoner/", "/vendor/onnxruntime/")) or path in (
            "/profile-worker.js", "/profile-reasoner-corpus.json", "/first-reader.js", "/spelling.js"
        ):
            files[path] = response
    page.on("response", capture)
    page.add_init_script("""
    window.Worker=class extends Worker {
        constructor(...args) {
            super(...args);
            if (!String(args[0]).includes('profile-worker')) return;
            window.reader = this;
            this.addEventListener('message', ({data})=>{
                if(['ready','error'].includes(data.type)) window.started=data;
            });
        }
    }""")
    page.goto(url, wait_until="domcontentloaded", timeout=60000)
    page.locator("input:visible").first.focus(timeout=20000)
    page.wait_for_function("!!window.started", timeout=90000)
    state = page.evaluate("started")
    assert state["type"] == "ready", state
    page.context.set_offline(True)
    path = "/profile-reasoner-corpus.json" if "/profile-reasoner-corpus.json" in files else "/v3/evidence.json"
    body = json.loads(files[path].body())
    docs = body["documents"] if isinstance(body, dict) else body
    ids = {d.get("record_id", d["id"]) for d in docs}
    assert len(ids) == len(docs) == state["records"]
    if "/v3/vocab.txt" in files:
        assert raw.get("/v3/vocab.txt")
    fingerprints = {
        k: sha256(raw[k] if k in raw else v.body()).hexdigest() for k, v in sorted(files.items())
    }
    assert "/profile-worker.js" in files and any(k.endswith(".wasm") for k in files)
    return ids, fingerprints


ASK = """request => new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>reject(Error("No answer received")),15000);
    function receive({data}) {
        if(data.id!==request.id || !["answered","error"].includes(data.type))return;
        clearTimeout(timeout);
        reader.removeEventListener("message",receive);
        resolve(data);
    }
    reader.addEventListener("message",receive);
    reader.postMessage(request);
})"""


def replay(browser, version, url):
    commit, label, protocol = version
    page = browser.new_page(reduced_motion="reduce")
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    ids, files = load_worker(page, url)
    page.context.on("request", lambda r: errors.append(r.url))
    if protocol == "thread":
        assert page.evaluate("started.verifiedReader"), "The optional reader did not load"
    family = "august" if protocol == "text" else "v3"
    mapping = {}
    for topic, aliases in json.loads(KEY.read_text()).items():
        matched = ids.intersection(aliases[family])
        assert matched and not matched.intersection(mapping), (commit, topic)
        mapping.update(dict.fromkeys(matched, topic))
    predictions = []
    for group, dialogue in enumerate(QUESTIONS.read_text().strip().split("\n\n"), 1):
        if protocol in ("turns", "questions", "thread"):
            page.evaluate("reader.postMessage({type:'forget'})")
        previous = []
        for turn, line in enumerate(dialogue.splitlines(), 1):
            target, question = line.split("|", 1)
            message = dict(
                type="ask", id=8000+len(predictions), question=question,
                **context(protocol, previous)
            )
            reply = page.evaluate(ASK, message)
            assert reply["type"] == "answered" and reply["answer"].strip(), reply
            sources = [s["id"] for s in reply["sources"]]
            assert set(sources) <= ids
            expected = [] if target == "-" else sorted(target.split())
            # An unrelated source must count as an error, even for a refusal.
            topics = sorted({mapping.get(s, "other/"+s) for s in sources})
            predictions.append(dict(
                group=group, turn=turn, sources=sources, topics=topics,
                expected=expected, match=expected == topics
            ))
            previous.append({**exchange(message, reply), "answer": reply["answer"]})
    assert not errors, errors
    page.close()
    subsets = {
        "all": predictions,
        "openers": [p for p in predictions if p["turn"] == 1],
        "followups": [p for p in predictions if p["turn"] > 1],
        "supported": [p for p in predictions if p["expected"]],
        "unsupported": [p for p in predictions if not p["expected"]],
    }
    metrics = {
        name: dict(matched=sum(p["match"] for p in rows), total=len(rows))
        for name, rows in subsets.items()
    }
    print(label, commit[:7], metrics, flush=True)
    return dict(
        commit=commit, label=label, protocol=protocol, records=len(ids), files=files,
        metrics=metrics, predictions=predictions
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--sites", type=Path)
    source.add_argument("--current-url")
    parser.add_argument("--save", type=Path)
    args = parser.parse_args()
    assert tuple(sha256(f.read_bytes()).hexdigest() for f in (QUESTIONS, KEY)) == RESERVE
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            headless=True, executable_path=os.getenv("CHROME", "/usr/bin/google-chrome")
        )
        if args.current_url:
            actual = replay(browser, VERSIONS[-1], args.current_url)
            assert actual == json.loads(REPORT.read_text())["versions"][-1]
            print("Current source IDs, topics, scores and worker fingerprints reproduced.")
        else:
            versions = []
            for version in VERSIONS:
                with serve(args.sites / version[0][:7]) as url:
                    versions.append(replay(browser, version, url))
            result = dict(
                browser=browser.version, questions=str(QUESTIONS), topics=str(KEY),
                questionsSha256=RESERVE[0], topicsSha256=RESERVE[1],
                scoring="Exact topic sets from the original sources or no sources on unsupported turns. Each version uses its own evidence and context. Prose and satisfaction are unscored.",
                versions=versions
            )
            if args.save:
                args.save.write_text(json.dumps(result, indent=2, ensure_ascii=False)+"\n")
            else:
                assert versions == json.loads(REPORT.read_text())["versions"]
                print("Every release reproduced.")
        browser.close()


if __name__ == "__main__":
    main()

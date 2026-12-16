"""Exercise visitor tasks in a real offline worker, separated from human ratings.

This is a development suite. Check the supported evidence AND the response
action. These assertions do not grade human comprehension or prose quality.
"""

import os
from pathlib import Path
import json
from playwright.sync_api import sync_playwright
from probe import read, url

RECORDS = {d["id"]: d for d in json.loads(Path("public/v3/evidence.json").read_text())}
TOPICS = {
    "kernel": "what's a GPU kernel?",
    "halo": "What is Halo?",
    "dax": "What is Dax?",
    "agents": "What are the five Slack agents for?",
}
ACTIONS = {
    "example": {"example"},
    "impact": {"why"},
    "meaning": {"why"},
    "use": {"plain", "why"},
    "source": {"proof"},
    "trust": {"proof"},
    "lost": {"plain"},
    "words": {"plain"},
    "repeat": {"plain"},
    "plain": {"plain"},
}

# Minimum receipts, not question-to-answer routes. Multiple examples can
# satisfy a broad question. For a term, a technical receipt alone is a miss.
REQUIRED = {
    "Identity": {"identity"},
    "Job": {"career"},
    "Current employer": {"career"},
    "Hiring": {"agents", "kernel"},
    "Strengths": {"agents", "kernel", "lead"},
    "Achievements": {"docathon", "kernel"},
    "Projects": {"agents", "kernel"},
    "Career": {"career", "anthology", "researcher"},
    "Education": {"education"},
    "Location": {"identity"},
    "Skills": {"stack"},
    "Leadership": {"lead"},
    "Weakness": {"limits"},
    "Awards": {"docathon"},
    "Public writing": {"writing"},
    "GitHub": {"github"},
    "Contact": {"contact"},
    "Savings": {"inkling"},
    "Site": {"adaptive"},
    "Halo meaning": {"halo"},
    "GPU term": {"kernel"},
}


def meets(topic, r):
    ids = set(r["ids"])
    if topic == "Résumé":
        return not ids and r.get("action") == "cv"
    if topic in {"Impact", "Work examples"}:
        return bool(ids & {"agents", "dax", "speed", "ocr", "reporting", "delivery"})
    if topic in {"GPU term", "Halo meaning"} and r.get("action") != "define":
        return False
    return REQUIRED[topic].issubset(ids)


def connect(p):
    p.add_init_script("""window.Worker=class extends Worker{
        constructor(...args){super(...args);if(String(args[0]).includes("profile-worker"))window.model=this;}
    };""")
    p.goto(url, wait_until="domcontentloaded", timeout=60000)
    p.wait_for_selector(".router-state.ready", timeout=90000)
    p.context.set_offline(True)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.context.on("request", lambda request: errors.append(request.url))
    return errors


def submitter(p):
    serial = 7000

    def ask(q, prior=None, kind="ask"):
        nonlocal serial
        serial += 1
        history = (
            [dict(id=prior["id"], sources=prior["ids"], question=prior.get("q", ""))]
            if prior
            else []
        )
        msg = p.evaluate(
            """m=>new Promise((resolve,reject)=>{
          function handle({data}){
            if(data.id!==m.id || data.type==='progress')return;
            clearTimeout(timeout);
            model.removeEventListener('message',handle);resolve(data);
          }
          const timeout=setTimeout(()=>reject(Error('no worker response')),12000);
          model.addEventListener('message',handle);model.postMessage(m);
        })""",
            dict(
                type=kind,
                id=serial,
                question=q,
                history=history,
                priorIds=history[-1]["sources"] if history else [],
            ),
        )
        assert msg["type"] == "answered", msg
        sources = msg.get("sources", [])
        ids = [s["id"] for s in sources]
        assert len(set(ids)) == len(ids) <= 3
        for s in sources:
            d = RECORDS[s["id"]]
            assert (s["url"], s["text"]) == (d["url"], d["text"]), q
            if s["mode"] in {"plain", "why", "example"}:
                key = "text" if s["mode"] == "plain" else s["mode"]
                assert s["sentence"] == d["plain"][key], (q, s["mode"])
        return dict(
            id=serial,
            q=q,
            ids=ids,
            action=msg.get("action"),
            answer=msg.get("answer", ""),
            deferred=msg.get("deferred", False),
            suggestion=msg.get("suggestion"),
        )

    return ask


def run(browser):
    p = browser.new_page(reduced_motion="reduce")
    errors = connect(p)
    ask = submitter(p)
    scores = {k: [] for k in ["plain", "slang", "typo"]}
    for topic, q, kind, goal in read("tests/first-visit.txt"):
        result = ask(q)
        ok = meets(topic, result)
        if not ok:
            print("WRONG", topic, kind, q, goal, result["ids"], result["action"])
        scores[kind].append(ok)
    for kind, rows in scores.items():
        print(kind, sum(rows), "/", len(rows))
        assert len(rows) == 24 and sum(rows) >= 23
    count = simple = 0
    for key, q in TOPICS.items():
        first = ask(q)
        assert first["ids"] == [key], first
        for label, text in read("tests/followup-tasks.txt"):
            r = ask(text, first)
            assert r["ids"] == [key] and r["action"] in ACTIONS[label], (key, label, r)
            count += 1
            simple += ACTIONS[label] == {"plain"}
    assert (count, simple) == (40, 16)
    print(count, "follow-ups retained the topic, including", simple, "simplifications")
    prior = ask(TOPICS["kernel"])
    correct = extra = 0
    for label, q in read("tests/clarity.txt"):
        r = ask(q, prior)
        simplified = r["action"] == "plain" and r["ids"] == prior["ids"]
        correct += label == "plain" and simplified
        extra += label != "plain" and simplified
        if simplified != (label == "plain"):
            print("Clarification mismatch", q, r["action"], r["ids"])
    print("Simplification", correct, "/ 32, unintended", extra, "/ 64")
    assert correct >= 30 and extra <= 1
    # Rewriting a multi-source answer must preserve the visible order,
    # even after the page presents the result in a different order.
    previous = ask("What are your strengths?")
    previous["ids"].reverse()
    assert len(previous["ids"]) == 3
    for label, q in read("tests/followup-tasks.txt"):
        r = ask(q, previous)
        assert r["ids"] == previous["ids"] and r["action"] in ACTIONS[label], (label, r)
    print("Ten multi-source follow-ups kept display order")
    for topic, q, _, _ in read("tests/first-visit.txt"):
        short = ask(q, kind="quick")
        if not short["deferred"] and topic in {"GPU term", "Halo meaning"}:
            assert meets(topic, short), short
    for q in ["where do i start", "hello?", "i dont know what to ask", "what can i ask you?"]:
        r = ask(q)
        assert r["action"] == "start" and not r["ids"], r
    for q in [
        "Do you work at Amazon?",
        "Did you win a Nobel Prize?",
        "what is your home address",
        "Can you start on Monday?",
        "what's your salary expectation?",
        "whats the weather like tomorrow",
    ]:
        r = ask(q)
        assert not r["ids"] and not r["action"], r
    for query, expected in [
        ("Where do you work and what did you study?", ["career", "education"]),
        ("Where did you go to school and where do you work now?", ["education", "career"]),
        ("Can I get a way to contact you and a summary of your experience?", ["contact", "career"]),
        ("What did you study and how can I get in touch?", ["education", "contact"]),
        ("Where can I see his GitHub and read his articles?", ["github", "writing"]),
        ("What languages do you know? What did you study at university?", ["stack", "education"]),
        ("What is your job and have you ever led anyone?", ["career", "lead"]),
        ("Can you see what I type?", ["profile"]),
    ]:
        fast = ask(query, kind="quick")
        assert fast["deferred"] or fast["ids"] == expected, fast
        r = ask(query)
        assert r["ids"] == expected, r
    for query in [
        "What do you earn and where do you work?",
        "What languages do you use and can you call me now?",
        "Tell me your role and your private phone number",
        "Which university did you attend and how much do you currently earn?",
    ]:
        assert ask(query, kind="quick")["deferred"], query
        r = ask(query)
        assert not r["ids"] and "one part" in r["answer"], r
    # During startup a reference may only use the already displayed records.
    # All genuine topic changes here must fall through to the full model.
    for question, mode in [("Explain that simply", "plain"), ("Why does that matter?", "why")]:
        r = ask(question, previous, "quick")
        assert not r["deferred"] and r["ids"] == previous["ids"] and r["action"] == mode, r
    for suite in ["sessions", "visits", "discussions", "recruiters", "field"]:
        for row in read("tests/" + suite + ".txt"):
            if row[0] == "-" or "@" in row[0]:
                assert ask(row[1], previous, "quick")["deferred"], row
    for label, q in read("tests/clarity.txt"):
        early = ask(q, previous, "quick")
        if label != "plain":
            assert early.get("action") != "plain", early
    assert not errors, errors
    print("Navigation, independent clauses, quick follow-ups and scope checked offline")
    p.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=os.getenv("CHROME", "/usr/bin/google-chrome"))
        run(b)
        b.close()

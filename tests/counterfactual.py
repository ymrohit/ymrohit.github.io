"""In-memory substitutions only. Never edit the shipping corpus."""

from playwright.sync_api import sync_playwright
from probe import probe
from pathlib import Path
import copy, json, os, random


def check(browser, docs, cases):
    p = browser.new_page()
    p.route("**/v3/evidence.json", lambda route: route.fulfill(json=docs))
    out = probe(p, cases)
    p.close()
    return out


def main():
    docs = json.loads(Path("public/v3/evidence.json").read_text())
    with sync_playwright() as pw:
        b = pw.chromium.launch(
            headless=True, executable_path=os.getenv("CHROME", "/usr/bin/google-chrome")
        )
        changed = copy.deepcopy(docs)
        random.Random(81).shuffle(changed)
        changes = [
            (
                "docathon",
                "47 points",
                "83 points",
                "How many points did he score at PyTorch Docathon?",
            ),
            (
                "inkling",
                "57.74%",
                "31.42%",
                "How much memory did the long Inkling run save?",
            ),
            ("mistral", "7.45", "8.78", "How fast was Mistral tokenization?"),
            (
                "agents",
                "five Slack agents",
                "seven Slack agents",
                "How many Slack agents did he ship?",
            ),
            (
                "kernel",
                "69 Triton",
                "42 Triton",
                "How many fast kernels did he produce?",
            ),
            (
                "razer",
                "16 perplexities",
                "12 perplexities",
                "What did his RaZeR rerun confirm?",
            ),
            (
                "education",
                "University of Hertfordshire",
                "University of Testville",
                "Which universities did he attend?",
            ),
            (
                "speed",
                "1–2 seconds",
                "0.3 seconds",
                "How much faster did he make the pages at work?",
            ),
        ]
        for key, before, after, q in changes:
            i = next(i for i, d in enumerate(changed) if d["id"] == key)
            assert before in changed[i]["text"]
            changed[i] = json.loads(
                json.dumps(changed[i], ensure_ascii=False).replace(before, after)
            )
            if key == "mistral":
                changed[i] = json.loads(
                    json.dumps(changed[i], ensure_ascii=False).replace("56.26%", "84.07%")
                )
        out = check(b, changed, [(key, q) for key, before, after, q in changes])
        ok = []
        for (key, before, after, q), r in zip(changes, out):
            ok.append(after in r["answer"] and before not in r["answer"])
            print("replacement", key, ok[-1])
            assert before not in r["answer"]
        print(sum(ok), "of", len(ok), "updated")
        assert all(ok), "The writer failed to follow a substitution"
        remaining = [d for d in docs if d["id"] not in {k for k, *_ in changes}]
        out = check(b, remaining, [("-", q) for _, _, _, q in changes])
        for (key, before, after, q), r in zip(changes, out):
            assert key not in r["predicted"] and before not in r["answer"]
        print(sum(r["correct"] for r in out), "of", len(out), "refused on removal")
        assert all(r["correct"] for r in out), "A removed source led to an unsupported answer"
        b.close()


if __name__ == "__main__":
    main()

"""Browser evaluation against real WASM. Optional planners are intercepted in memory.
Usage: python tests/compare.py tests/unseen.txt .training/balancedone.onnx .training/balanceddense.onnx
"""

import json, os, sys, hashlib
from pathlib import Path
from playwright.sync_api import sync_playwright
from probe import probe, read


def main():
    cases = read(sys.argv[1])
    result = {}
    with sync_playwright() as pw:
        b = pw.chromium.launch(
            headless=True, executable_path=os.getenv("CHROME", "/usr/bin/google-chrome")
        )
        for target in ["public/v3/planner.onnx"] + sys.argv[2:]:
            path = Path(target)
            p = b.new_page()
            if target != "public/v3/planner.onnx":
                p.route(
                    "**/v3/planner.onnx",
                    lambda r: r.fulfill(
                        path=path, content_type="application/octet-stream"
                    ),
                )
            print("Model", target)
            out = probe(p, cases)
            result[path.stem] = dict(
                sha256=hashlib.sha256(path.read_bytes()).hexdigest(),
                exact=sum(r["correct"] for r in out),
                total=len(out),
                no_answer=sum(r["expected"] == "-" for r in out),
                declined_correctly=sum(
                    r["expected"] == "-" and r["correct"] for r in out
                ),
                predictions=[
                    {
                        k: v
                        for k, v in r.items()
                        if k in ["q", "expected", "predicted", "correct"]
                    }
                    for r in out
                ],
            )
            p.close()
        b.close()
    if os.getenv("REPORT"):
        Path(os.environ["REPORT"]).write_text(
            json.dumps(result, indent=2, ensure_ascii=False) + "\n"
        )


if __name__ == "__main__":
    main()

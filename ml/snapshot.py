"""Pack public text vectors from the release WASM worker on a local preview.

Generate after changes to public records, catalog text, encoder or projection.
The normal worker also handles stale, corrupt or missing snapshots offline.
"""

import base64
import hashlib
import os
from pathlib import Path
from urllib.parse import urlparse

import numpy as np
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
url = os.getenv("PROFILE_URL", "http://127.0.0.1:4187/")
assert urlparse(url).hostname in ("localhost", "127.0.0.1", "::1")

# Only the build browser receives this listener. It dumps the real unpadded
# hidden states from the normal WASM path before any query has been entered.
capture = """
self.addEventListener("message",({data})=>{
  if(data.type!=="load") return;
  pending.then(()=>{
    const {inputs,docs,key}=state;
    const tokens = docs.map((_,i)=>{
      const start = i*DOC;
      const count = inputs.d.data.subarray(start,start+DOC).indexOf(102n)+1;
      return inputs.dh.data.subarray(start*WIDTH,(start+count)*WIDTH);
    });
    self.postMessage({type:"capture",tokens,key});
  });
});
"""
with sync_playwright() as pw:
    browser = pw.chromium.launch(
        headless=True, executable_path=os.getenv("CHROME", "/usr/bin/google-chrome")
    )
    p = browser.new_page()
    worker = (root / "public/profile-worker.js").read_text()
    p.route(
        "**/profile-worker.js*",
        lambda route: route.fulfill(body=worker + capture, content_type="text/javascript"),
    )
    p.route(
        "**/v3/memory.bin",
        lambda route: route.fulfill(body=b"", content_type="application/octet-stream"),
    )
    p.add_init_script("""
    window.Worker=class extends Worker {
      constructor(...args) {
        super(...args);
        this.addEventListener("message", ({data})=>{
          if(data.type==="index") window.catalog=Object.values(data.vectors);
          if(data.type==="capture") window.captured=data;
        });
      }
    }""")
    p.goto(url)
    p.wait_for_function("window.catalog && window.captured", timeout=60000)
    key, data = p.evaluate("""async()=>{
      const {key,tokens}=captured;
      const reader = new FileReader();
      const result = new Promise(resolve=>reader.onload=()=>resolve(reader.result.split(",")[1]));
      reader.readAsDataURL(new Blob([...tokens,...catalog]));
      return [key,await result];
    }""")
    browser.close()

values = np.frombuffer(base64.b64decode(data), dtype="<f4")
half = values.astype("<f2")
assert len(key) == 64 and 0 < len(half) < 4_000_000 and np.isfinite(half).all()
payload = half.tobytes()
output = root / "public/v3/memory.bin"
output.write_bytes(key.encode() + hashlib.sha256(payload).hexdigest().encode() + payload)
print(output, output.stat().st_size, "bytes, max absolute error", float(abs(half - values).max()))

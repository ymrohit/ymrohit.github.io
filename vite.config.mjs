import { interview, studiesPlugin } from "./scripts/studies.mjs";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { defineConfig } from "vite";
import opening from "./scripts/highlights.mjs";
import react from "@vitejs/plugin-react";

const binaries = Object.fromEntries([
  "v3/first.bin", "v3/letters.bin", "v3/requests.bin", "v3/encoder.onnx", "v3/dialogue.onnx", "v3/positions.onnx", "v3/words.bin", "v3/planner.onnx", "v3/related.onnx",
  "v3/reader.bin", "v3/memory.bin", "v3/writer.onnx", "vendor/onnxruntime/ort-wasm-simd-threaded.wasm",
].map(path => {
  const bytes = readFileSync("public/"+path);
  return [path,{sha256:createHash("sha256").update(bytes).digest("hex"),bytes:bytes.length}];
}));

export default defineConfig({
  define: {
    __OPENING_RECORDS__: opening,
    __EVIDENCE_KEY__: JSON.stringify(createHash("sha256").update(readFileSync("public/v3/evidence.json")).digest("hex")),
    __INTERVIEW_METRICS__: JSON.stringify(interview),
    __WORKER_URL__: JSON.stringify("/profile-worker.js?v="+createHash("sha256")
      .update(readFileSync("public/profile-worker.js")).update(readFileSync("public/first-reader.js")).update(readFileSync("public/spelling.js")).digest("hex").slice(0,16)),
    __PUBLIC_BINARIES__: JSON.stringify(binaries),
  },
  build: {
    outDir: "dist/client",
  },
  optimizeDeps: {
    include: ["react", "react-dom/client"],
  },
  server: {
    host: "0.0.0.0",
    allowedHosts: ["terminal.local"],
    warmup: {
      clientFiles: ["./src/main.jsx"],
    },
  },
  plugins: [react(), studiesPlugin()],
});

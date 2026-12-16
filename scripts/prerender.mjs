// Use the same React tree for the first paint and for hydration. This process
// only runs at build time. No request to an application server is needed.
import { readFile, writeFile } from "node:fs/promises";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import opening from "./highlights.mjs";
import { createServer } from "vite";

const file="dist/client/index.html";
const template=await readFile(file,"utf8");
const server=await createServer({
  configFile:false,
  define:{__OPENING_RECORDS__:opening},
  appType:"custom",
  esbuild:{jsx:"automatic"},
  optimizeDeps:{noDiscovery:true},
  server:{middlewareMode:true,hmr:false,watch:null}
});
try {
  const {App}=await server.ssrLoadModule("/src/App.jsx");
  const initial=renderToString(createElement(App));
  const marker='<div id="root"></div>';
  if (!template.includes(marker) || !initial.includes("profile-prompt")) {
    throw Error("The portfolio did not render");
  }
  await writeFile(file,template.replace(marker,()=>'<div id="root" data-initial>'+initial+'</div>'));
} finally {
  await server.close();
}

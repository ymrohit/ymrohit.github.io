// Use the same React tree for the first paint and for hydration. This process
// only runs at build time. No request to an application server is needed.
import { readFileSync } from "node:fs";
import { sitemap } from "./discovery.mjs";
import { readFile, writeFile } from "node:fs/promises";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import opening from "./highlights.mjs";
import { createServer } from "vite";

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
  const startup=await readFile(new URL("../src/first-paint.js",import.meta.url),"utf8");
  for (const offlineDemo of [false,true]) {
    const file=offlineDemo ? "dist/client/offline/index.html" : "dist/client/index.html";
    const template=await readFile(file,"utf8");
    const initial=renderToString(createElement(App,{offlineDemo}));
    const marker='<div id="root"></div>';
    if (!template.includes(marker) || !initial.includes("profile-prompt")) {
      throw Error("The portfolio did not render for "+file);
    }
    await writeFile(file,template.replace(marker,()=>
      '<div id="root" data-initial>'+initial+'</div>\n<script>'+startup+'</script>'));
  }
} finally {
  await server.close();
}

// Hash the rendered homepage, not the empty application shell.
await writeFile("dist/client/sitemap.xml",sitemap(path=>readFileSync("dist/client"+path+"index.html")));

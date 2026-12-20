import React from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import "@fontsource-variable/manrope";
import { App } from "./App.jsx";
import "./styles.css";
import "./portfolio.css";
import "./evidence.css";
import "./articles.css";
import "./visit.css";
import "./offline.css";
import "./print.css";

const root=document.getElementById("root");
// Print a deterministic public profile, even after a private question or
// a personalised visit. Never copy live input values into print output.
const fallback=document.getElementById("public-profile");
if (fallback) {
  // In a scripting-enabled browser <noscript> contains the build's raw
  // markup. Parse just that static copy when a print is requested.
  let sheet;
  window.addEventListener("beforeprint",()=>{
    sheet ??= new DOMParser().parseFromString(fallback.textContent,"text/html").querySelector(".paper");
    if (sheet) document.body.append(sheet);
  });
  window.addEventListener("afterprint",()=>sheet?.remove());
}

const homepage=(
  <React.StrictMode>
    <App offlineDemo={/^\/offline\/?$/.test(location.pathname)}/>
  </React.StrictMode>
);
if (root.hasAttribute("data-initial")) {
  root.dispatchEvent(new Event("profile:hydrate"));
  hydrateRoot(root,homepage);
} else createRoot(root).render(homepage);

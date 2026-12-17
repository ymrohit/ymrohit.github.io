// Inlined after the static portfolio, before the deferred React bundle.
// Keep just the most recent action. The question lives in its input.
(() => {
  const root=document.getElementById("root");
  const input=root.querySelector("#profile-prompt");
  const submit=input.form.querySelector("button");
  const label=root.querySelector(".router-state").lastChild;
  const initial=label.nodeValue;
  const events=new AbortController();
  const options={signal:events.signal};
  let pending;
  function remember(node) {
    pending?.removeAttribute("aria-busy");
    pending=node;
    pending?.setAttribute("aria-busy","true");
    label.nodeValue=node===input.form ? "Question queued · starting" : initial;
  }
  input.addEventListener("input",()=>{
    remember(null);
    submit.disabled=!input.value.trim() || input.value.length>400;
  },options);
  input.form.addEventListener("submit",event=>{
    event.preventDefault();
    if (!submit.disabled) remember(input.form);
  },options);
  root.addEventListener("click",event=>{
    const target=event.target.closest("a,button");
    if (target && target!==submit) remember(target.matches("button") ? target : null);
  },options);
  root.addEventListener("keydown",event=>{
    if (event.key==="Escape" && !event.isComposing) remember(null);
  },options);

  // Restore exactly the server markup for hydration. Wait for the controlled
  // input to adopt any typed text before handing the action to React.
  root.addEventListener("profile:hydrate",()=>{
    events.abort();
    const action=pending;
    remember(null);
    submit.disabled=true;
    if (action) root.addEventListener("profile:ready",()=>queueMicrotask(()=>{
      if (!action.isConnected) return;
      if (action===input.form) action.requestSubmit();
      else action.click();
    }),{once:true});
  },options);

  // If the module failed, the browser still fires load. Use the same public
  // CV as the script-free page so there are no dead controls on screen.
  window.addEventListener("load",()=>{
    events.abort();
    const html=document.getElementById("public-profile").textContent;
    const fallback=new DOMParser().parseFromString(html,"text/html");
    const tools=fallback.querySelector(".cv-tools");
    const retry=document.createElement("a");
    retry.href=location.href;
    retry.textContent="Retry interactive view ↻";
    retry.onclick=event=>{event.preventDefault();location.reload();};
    tools.firstElementChild.replaceWith(retry);
    root.replaceWith(tools,fallback.querySelector(".paper"));
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  },options);
})();

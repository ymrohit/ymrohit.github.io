// Cloudflare Pages builds independently of GitHub Pages. Its only dynamic
// route verifies one IndexNow ownership file. No secret lives in this repo.
const expected = "618f90522b79e1512047e1852506cb011664e351981f09e525ae51d18c8833e0";

export async function onRequest({request, next}) {
  const url = new URL(request.url);
  if (url.hostname !== "ymrohit.com" || !["GET", "HEAD"].includes(request.method)) return next();
  const key = /^\/indexnow-([0-9a-f]{32})\.txt$/.exec(url.pathname)?.[1];
  if (!key) return next();

  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  const digest = Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2,"0")).join("");
  if (digest !== expected) return next();

  return new Response(request.method === "HEAD" ? null : key, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}

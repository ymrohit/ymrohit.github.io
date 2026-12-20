import assert from "node:assert/strict";

// One inert data block is allowed. Static pages still have no executable
// scripts (including scripts with src, inline handlers or extra data tags).
export function pageMetadata(html, { interactive = false } = {}) {
  const pattern = /<script type="application\/ld\+json">([^<]+)<\/script>/g;
  const matches = [...html.matchAll(pattern)];
  assert.equal(matches.length, 1);
  assert.ok(matches[0].index < html.indexOf("</head>"));
  const result = JSON.parse(matches[0][1]);
  assert.equal(result["@context"], "https://schema.org");
  assert.ok(Array.isArray(result["@graph"]));
  if (!interactive) {
    assert.doesNotMatch(html.replace(pattern, ""), /<script\b|<[^>]+\son\w+\s*=|<[^>]+\shref=["']\s*javascript:/i);
  }
  return result["@graph"];
}

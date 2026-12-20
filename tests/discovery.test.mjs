import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { profile, byId, selectedWork } from "../src/data.js";
import { cvPdf } from "../src/cv-link.js";
import { createHash } from "node:crypto";
import { sitemap, studyHead } from "../scripts/discovery.mjs";
import { pageMetadata } from "./page-metadata.mjs";

const read = path => readFileSync("dist/client/"+path, "utf8");
const origin = "https://ymrohit.com";
const paths = ["/", "/cv/", "/offline/", ...selectedWork.map(id => "/work/"+id+"/")];
const pages = paths.map(path => {
  const url = origin+path;
  const html = read(path.slice(1)+"index.html");
  const nodes = pageMetadata(html, {interactive:path==="/" || path==="/offline/"});
  const page = nodes.find(node => node["@id"] === url);
  const person = nodes.find(node => node["@type"] === "Person");
  return {path,url,html,nodes,page,person};
});

test("every indexable HTML page is discoverable in the sitemap exactly once, without query strings or fragments", () => {
  const built = readdirSync("dist/client", {recursive:true})
    .filter(f => f.endsWith(".html")).map(f => "/"+f.replaceAll("\\","/").replace(/index\.html$/, ""));
  assert.deepEqual(built.sort(), [...paths, "/404.html"].sort());
  const xml = read("sitemap.xml");
  assert.match(xml,/^<\?xml version="1\.0" encoding="UTF-8"\?>\s*<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
  assert.match(xml,/<\/urlset>\s*$/);
  const urls = [...xml.matchAll(/<url><loc>([^<]+)<\/loc>(?:<lastmod>[^<]+<\/lastmod>)?<\/url>/g)].map(m=>m[1]);
  assert.deepEqual(urls.sort(),paths.map(path=>origin+path).sort());
  assert.equal(new Set(urls).size,urls.length);
  const rules = read("robots.txt");
  assert.doesNotMatch(rules,/[<>]/);
  assert.match(rules,/^User-agent: OAI-SearchBot\nAllow: \/$/m);
  assert.match(rules,/^User-agent: GPTBot\nDisallow: \/$/m);
  assert.match(rules,/^User-agent: \*\nAllow: \/$/m);
  assert.deepEqual(rules.match(/^Sitemap:.+$/gm),["Sitemap: "+origin+"/sitemap.xml"]);
});

test("the same public identity, titles and source links are present before any client code runs", () => {
  const [home,cv] = pages;
  const titles = new Set(), descriptions = new Set();
  const personId = origin+"/#rohit";
  for (const {url,path,html,nodes,page,person} of pages) {
    assert.equal((html.match(/rel="canonical"/g) || []).length,1);
    assert.ok(html.includes('<link rel="canonical" href="'+url+'"'));
    assert.ok(html.includes('<meta property="og:url" content="'+url+'"'));
    assert.doesNotMatch(html,/noindex|nosnippet/i);
    assert.ok(html.includes("<title>"+page.name+"</title>"));
    assert.ok(html.includes('<meta name="description" content="'+page.description+'"'));
    titles.add(page.name);
    descriptions.add(page.description);
    assert.equal(page.url,url);
    assert.equal(page.author["@id"],personId);
    assert.equal(person["@id"],personId);
    assert.equal(person.name,profile.name);
    assert.deepEqual(person.sameAs,[profile.githubUrl,profile.huggingFaceUrl,profile.linkedinUrl]);
    assert.ok(!JSON.stringify(nodes).includes(profile.email));
    assert.equal(nodes.find(n=>n["@type"]==="WebSite").url,origin+"/");
    if (!path.startsWith("/work/")) {
      assert.equal(page.mainEntity["@id"],personId);
      assert.equal(page.citation.url,byId("docathon-2026").sourceUrl);
      assert.ok(html.includes('href="'+page.citation.url+'"'));
      continue;
    }
    const article=nodes.find(n=>n["@type"]==="Article");
    assert.equal(page.mainEntity["@id"],article["@id"]);
    assert.equal(article.mainEntityOfPage["@id"],url);
    assert.equal(article.author["@id"],personId);
    assert.ok(article.citation.length);
    for (const source of article.citation) {
      assert.equal(new URL(source.url).protocol,"https:");
      assert.ok(html.includes('href="'+source.url+'"'),source.url);
    }
    assert.ok(html.includes('href="'+article.about.url+'"'));
    assert.equal(article.about.name,byId(path.split("/")[2]).title);
  }
  assert.equal(titles.size,paths.length);
  assert.equal(descriptions.size,paths.length);
  assert.equal(home.page["@type"],"ProfilePage");
  assert.deepEqual(home.page.hasPart.map(p=>p.url).sort(),pages.slice(1).map(p=>p.url).sort());
  assert.equal(cv.page.encoding.contentUrl,origin+cvPdf);
  assert.ok(cv.html.includes('href="'+cvPdf+'" download'));
});

test("the initial homepage and the no-script version lead directly to the work", () => {
  const html = pages[0].html;
  const fallback = html.match(/<noscript[^>]*>([\s\S]*?)<\/noscript>/)[1];
  const app = html.split("</noscript>")[1];
  const directory = app.match(/<nav class="study-directory"[^>]*>([\s\S]*?)<\/nav>/)[1];
  for (const id of selectedWork) {
    const href='href="/work/'+id+'/"';
    assert.ok(directory.includes(href) && directory.includes(byId(id).title),id);
    assert.ok(fallback.includes(href),id);
    assert.ok(pages[1].html.includes(href),id);
  }
  assert.ok(app.includes('href="/cv/"'));
  const award = read("work/docathon-2026/index.html");
  const reviews = [...award.matchAll(/href="(https:\/\/github\.com\/pytorch\/[^"]+\/pull\/\d+)"/g)];
  assert.equal(new Set(reviews.map(m=>m[1])).size,19);
  assert.ok(award.includes(byId("docathon-2026").sourceUrl));
});

test("titles and citations cannot close the structured data block", () => {
  const item=byId("halo");
  const label='</script><script src="https://example.invalid/"></script>&';
  const html=studyHead("<head><title>Template</title></head>",{
    item, headline:label, description:label, links:[{label,url:item.sourceUrl}],
  });
  const article=pageMetadata(html).find(n=>n["@type"]==="Article");
  assert.equal(article.headline,label);
  assert.equal(article.citation[0].name,label);
  assert.ok(!html.includes('<script src='));
});

test("the profile portrait stays consistent while the offline demo has a wide social preview", () => {
  const photo = origin + profile.portrait;
  const data = readFileSync("dist/client"+profile.portrait);
  assert.match(photo, /\/rohit-yelukati-mahendra\.jpg$/);
  assert.equal(data.subarray(0,3).toString("hex"),"ffd8ff");
  const {page,html} = pages[0];
  assert.equal(page.primaryImageOfPage["@type"],"ImageObject");
  assert.equal(page.primaryImageOfPage.caption,profile.name);
  assert.equal(page.primaryImageOfPage.contentUrl,photo);
  assert.equal(page.primaryImageOfPage.encodingFormat,"image/jpeg");
  assert.ok(html.includes('src="'+profile.portrait+'" alt="'+profile.name+'"'));
  for (const {path,html,person,page} of pages) {
    assert.equal(person.image,photo);
    if (path === "/offline/") {
      const preview = "/assets/interview-offline.jpg";
      const image = origin + preview;
      assert.equal(readFileSync("dist/client"+preview).subarray(0,3).toString("hex"),"ffd8ff");
      assert.equal(page.primaryImageOfPage.contentUrl,image);
      assert.ok(html.includes('<meta property="og:image" content="'+image+'"'));
      assert.ok(html.includes('<meta property="og:image:width" content="1200"'));
      assert.ok(html.includes('<meta property="og:image:height" content="627"'));
      assert.ok(html.includes('<meta name="twitter:card" content="summary_large_image"'));
      assert.ok(html.includes('<meta name="twitter:image" content="'+image+'"'));
      assert.ok(html.includes('id="profile-prompt"') && html.includes('data-initial'));
      assert.ok(html.includes("Interview my CV.") && html.includes("How much memory did Halo save?"));
      assert.ok(pages[0].html.includes('href="/offline/"'));
      continue;
    }
    assert.ok(html.includes('<meta property="og:image" content="'+photo+'"'));
    assert.ok(html.includes('<meta property="og:image:type" content="image/jpeg"'));
    assert.ok(html.includes('<meta name="twitter:image" content="'+photo+'"'));
    assert.ok(!html.includes("rohit-avatar.png"));
  }
});

test("the Inkling result is readable as text and links to the published measurements", () => {
  const opening=pages[0].html.split("</noscript>")[1].replace(/<[^>]*>/g,"");
  const row=pages[0].html.match(/<article [^>]*id="halo">([\s\S]*?)<\/article>/)[1].replace(/<[^>]*>/g,"");
  const {inkling} = JSON.parse(readFileSync("src/measurements.json","utf8"));
  const [memory,rate,time] = inkling.changes;
  assert.ok([memory,rate,time].every(n=>n<0));
  assert.ok(opening.includes(row));
  assert.ok(row.includes("Halo "+(-memory)+"% less memory"));
  assert.ok(row.includes("Inkling-2-Mini") && row.includes("H200"));
  assert.ok(row.includes(inkling.memory.join(" to ")+" GiB"));
  assert.ok(row.includes("Warm throughput fell "+(-rate)+"%"));
  assert.ok(row.includes("finished "+(-time)+"% sooner"));
  const {page,html}=pages.find(p=>p.path==="/work/halo/");
  const result=html.match(/<p class="study-result" id="result">([^<]+)<\/p>/)[1];
  assert.ok(page.description.includes(profile.name));
  for(const fact of ["Inkling-2-Mini","53.63","22.66","57.74%","3.05%","1.51%","200 updates","H200"]) {
    assert.ok(result.includes(fact),fact);
  }
  assert.match(html,/inkling_memory\/scale\/result\.json\.html/);
});

test("each OpenSceneSense package is linked to its own source and named author", () => {
  for (const id of ["openscenesense","openscenesense-ollama"]) {
    const {nodes,html,person}=pages.find(p=>p.path==="/work/"+id+"/");
    const code=nodes.find(n=>n["@type"]==="Article").about;
    assert.equal(code["@type"],"SoftwareSourceCode");
    assert.equal(code.author["@id"],person["@id"]);
    assert.equal(code.programmingLanguage,"Python");
    assert.equal(code.codeRepository,"https://github.com/ymrohit/"+id);
    assert.equal(code.sameAs,"https://pypi.org/project/"+id+"/");
    assert.ok(html.includes('href="'+code.sameAs+'"'));
  }
});

test("the error page offers usable recovery links and stays out of the index", () => {
  const html = read("404.html");
  assert.match(html,/<meta name="robots" content="noindex">/);
  assert.match(html,/<h1>Page not found<\/h1>/);
  assert.doesNotMatch(html,/<script|rel="canonical"|profile-worker/i);
  assert.ok(html.includes('src="'+profile.portrait+'"'));
  assert.ok(html.includes(profile.name));
  assert.ok(pages[0].html.includes('id="work"'));
  for (const href of ["/","/#work","/cv/"]) assert.ok(html.includes('href="'+href+'"'));
  assert.ok(!read("sitemap.xml").includes("404"));
});

test("only the verification prefix uses a function and arbitrary keys cannot be reflected", async () => {
  assert.deepEqual(JSON.parse(read("_routes.json")), {version:1,include:["/indexnow-*"],exclude:[]});
  const {onRequest} = await import("../functions/[file].js");
  const missing = new Response(null,{status:404});
  const bad = "indexnow-"+"0".repeat(32)+".txt";
  for (const [url,method] of [
    [origin+"/","GET"], [origin+"/robots.txt","GET"], [origin+"/indexnow-missing.txt","GET"],
    [origin+"/"+bad,"GET"], [origin+"/"+bad,"HEAD"], [origin+"/"+bad,"POST"],
    ["https://www.ymrohit.com/"+bad,"GET"],
  ]) {
    assert.equal(await onRequest({request:new Request(url,{method}),next:()=>missing}),missing);
  }
});

test("the sitemap dates only the exact HTML revisions that were recorded", () => {
  const xml = read("sitemap.xml");
  const revisions = JSON.parse(readFileSync("scripts/sitemap-revisions.json","utf8"));
  assert.equal(xml, sitemap(path => read(path.slice(1)+"index.html")));
  assert.doesNotMatch(sitemap(), /lastmod/);
  assert.doesNotMatch(sitemap(() => "edited content"), /lastmod/);
  for (const {path,html,url} of pages) {
    const record = revisions[path];
    const matching = record && createHash("sha256").update(html).digest("hex")===record.sha256;
    const entry = xml.split("<loc>"+url+"</loc>")[1].split("</url>")[0];
    if (!matching) {
      assert.equal(entry,"");
      continue;
    }
    assert.equal(new Date(record.modified).toISOString(),record.modified.replace("Z",".000Z"));
    assert.equal(entry,"<lastmod>"+record.modified+"</lastmod>");
  }
});

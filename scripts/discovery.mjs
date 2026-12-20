// Build-time only. The same public work list drives the HTML, sitemap and
// structured data. No runtime answers, visitor state or contact fields enter it.
import { createHash } from "node:crypto";
import revisions from "./sitemap-revisions.json" with { type: "json" };
import { profile, byId, selectedWork } from "../src/data.js";
import { cvPdf } from "../src/cv-link.js";
import { escape } from "./study-figures.mjs";

const origin = "https://ymrohit.com";
const home = origin + "/";
const cv = home + "cv/";
const demo = home + "offline/";
const demoImage = origin + "/assets/interview-offline.jpg";
const demoAlt = "Interview my CV. Even offline. Rohit Yelukati Mahendra";
const studyUrl = id => home + "work/" + id + "/";
const award = byId("docathon-2026");
const author = {
  "@type": "Person", "@id": home + "#rohit",
  name: profile.name, alternateName: profile.handle, url: home,
  jobTitle: "Applied AI Engineer",
  image: origin + profile.portrait,
  sameAs: [profile.githubUrl, profile.huggingFaceUrl, profile.linkedinUrl],
};
const person = { "@id": author["@id"] };
const website = {
  "@type": "WebSite", "@id": home + "#website",
  name: profile.name, url: home, publisher: person, inLanguage: "en-GB",
};
const parts = [
  { url: cv, name: "Public CV" },
  { url: demo, name: "Interview my CV offline" },
  ...selectedWork.map(id => ({ url: studyUrl(id), name: byId(id).title })),
];

// A publication date belongs to a particular HTML revision. Leave it out
// when previewing the site or when a newer page has no recorded date yet.
export function sitemap(readPage) {
  const rows = [home, ...parts.map(p=>p.url)].map(url => {
    const path = new URL(url).pathname;
    const record = revisions[path];
    let date = "";
    if (readPage && record) {
      const digest = createHash("sha256").update(readPage(path)).digest("hex");
      if (digest === record.sha256) date = "<lastmod>"+escape(record.modified)+"</lastmod>";
    }
    return "  <url><loc>" + escape(url) + "</loc>" + date + "</url>";
  });
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...rows,
    "</urlset>", "",
  ].join("\n");
}

export const crawlFiles = {
  "robots.txt": [
    "# Search is separate from model training. Cloudflare adds its managed rules first.",
    "User-agent: OAI-SearchBot", "Allow: /", "",
    "User-agent: GPTBot", "Disallow: /", "",
    "User-agent: *", "Allow: /", "",
    "Sitemap: " + home + "sitemap.xml", "",
  ].join("\n"),
  "sitemap.xml": sitemap(),
};

function head(template, page, article) {
  const { url, name, description } = page;
  const graph = [
    website,
    article ? author : { ...author, award: "First place worldwide, " + award.title + " (47 points)" },
    {
      "@id": url, inLanguage: "en-GB", isPartOf: { "@id": website["@id"] },
      author: person, ...page,
    },
  ];
  if (article) graph.push(article);
  // A title or citation containing </script> must stay inert inside HTML.
  const json = JSON.stringify({ "@context": "https://schema.org", "@graph": graph })
    .replaceAll("<", "\\u003c").replaceAll(">", "\\u003e").replaceAll("&", "\\u0026");
  const large = url === demo;
  const og = {
    type: article ? "article" : url === home ? "profile" : "website",
    title: name, description, url, site_name: website.name, locale: "en_GB",
    image: large ? demoImage : author.image, "image:alt": large ? demoAlt : author.name,
    "image:type": "image/jpeg", "image:width": large ? "1200" : "460", "image:height": large ? "627" : "460",
  };
  const tags = [
    "<title>" + escape(name) + "</title>",
    '<meta name="description" content="' + escape(description) + '" />',
    '<meta name="author" content="' + escape(author.name) + '" />',
    '<link rel="canonical" href="' + escape(url) + '" />',
    ...(url === cv ? ['<link rel="alternate" type="application/pdf" href="' + origin + cvPdf + '" />'] : []),
    ...Object.entries(og).map(([key,value]) => '<meta property="og:' + key + '" content="' + escape(value) + '" />'),
    '<meta name="twitter:card" content="' + (large ? "summary_large_image" : "summary") + '" />',
    '<meta name="twitter:image" content="' + escape(og.image) + '" />',
    '<meta name="twitter:image:alt" content="' + escape(og["image:alt"]) + '" />',
    '<script type="application/ld+json">' + json + '</script>',
  ];
  const marker = /<title>[^<]*<\/title>/;
  if (!marker.test(template)) throw Error("Page title is missing for " + url);
  return template.replace(marker, () => tags.join("\n    "));
}

export function profileHead(template, standalone = false, offlineDemo = false) {
  const shared = { mainEntity: person, citation: { "@type": "WebPage", url: award.sourceUrl } };
  if (offlineDemo) return head(template, {
    ...shared, "@type": "WebPage", url: demo, name: "Interview my CV offline | " + profile.name,
    description: "Load the reader, disconnect and ask Rohit Yelukati Mahendra’s CV a follow-up. Small models find the evidence in your browser. Your questions stay in the tab.",
    primaryImageOfPage: {
      "@type": "ImageObject", url: demoImage, contentUrl: demoImage,
      encodingFormat: "image/jpeg", caption: demoAlt, width: 1200, height: 627,
    },
  });
  return head(template, standalone ? {
    ...shared, "@type": "WebPage", url: cv, name: profile.name + " | Public CV",
    description: "Rohit Yelukati Mahendra’s two-page CV covers his applied AI roles, Python engineering, GPU research, open-source projects and education.",
    encoding: { "@type": "MediaObject", encodingFormat: "application/pdf", contentUrl: origin + cvPdf },
  } : {
    ...shared, "@type": "ProfilePage", url: home,
    primaryImageOfPage: {
      "@type": "ImageObject", url: author.image, contentUrl: author.image,
      encodingFormat: "image/jpeg", caption: author.name,
    },
    name: profile.name + " | Applied AI and GPU engineering",
    description: "Rohit Yelukati Mahendra is an applied AI engineer in Birmingham, UK. Explore his PyTorch Docathon win, GPU benchmarks and AI that runs in your browser.",
    hasPart: parts.map(({url,name}) => ({ "@type": "WebPage", "@id": url, url, name })),
  });
}

export function studyHead(template, { item, headline, title = item.title, description, links }) {
  const url = studyUrl(item.id);
  const name = title + " | " + profile.name;
  const id = url + "#article";
  return head(template, {
    "@type": "WebPage", url, name, description, mainEntity: { "@id": id },
  }, {
    "@type": "Article", "@id": id, url, headline, description,
    author: person, inLanguage: "en-GB", mainEntityOfPage: { "@id": url },
    about: item.packageUrl ? {
      "@type": "SoftwareSourceCode", name: item.title, author: person,
      url: item.sourceUrl, codeRepository: item.sourceUrl,
      programmingLanguage: "Python", sameAs: item.packageUrl,
    } : { "@type": "Thing", name: item.title, url: item.evidenceUrl || item.sourceUrl },
    citation: links.map(link => ({ "@type": "CreativeWork", url: link.url, name: link.label })),
  });
}

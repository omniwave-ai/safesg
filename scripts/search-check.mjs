import { analysis } from "../src/analysis.js";
import { noticeBriefPath } from "./notice-brief.mjs";
import briefs from "../data/briefs.json" with { type: "json" };
import { briefPath } from "./quarterly.mjs";
import { organisations } from "../src/public-data.js";
import { canonicalOrganisation, organisationSlug } from "../src/pages.js";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { origin, canonicalIncident } from "./search.mjs";
import { records } from "./load.mjs";

const read = (name) => readFileSync("dist/" + name, "utf8");
const release = JSON.parse(read("manifest.json"));
const archive = origin + "releases/" + release.version + "/";
const sitemap = read("sitemap.xml");
const urls = Array.from(sitemap.matchAll(/<loc>(.*?)<\/loc>/g), (m) => m[1]);
assert.equal(new Set(urls).size, urls.length);
const starter = read("index.html")
  .split('<div id="starter">')[1]
  .split("<script id=payload")[0];
const homeCases = [...starter.matchAll(/href="(\/incidents\/SG-\d+)"/g)];
for (const [, path] of homeCases)
  assert(
    urls.includes(new URL(path, origin).href),
    "Homepage incident missing from sitemap: " + path,
  );
assert.equal(
  homeCases.length,
  (starter.match(/data-day="[^"]+" href="\/incidents|class="item"|class="dispatch"|class="top-update"|data-reading-case/g) || []).length,
);
assert(starter.includes('href="' + origin + 'methodology/personal-harm"'));
const groups = organisations(records);
for (const [org, rows] of groups) {
  const html = read("organisations/" + organisationSlug(org) + ".html");
  assert(
    html.includes('rel="canonical" href="' + canonicalOrganisation(org) + '"'),
  );
  checkCard(html, org);
  assert.equal(html.includes("noindex"), rows.length === 1);
  assert.equal(
    (html.match(/class=org-history id="case-SG-\d+">/g) || []).length >= rows.length,
    true,
  );
  for (const r of rows) {
    assert(html.includes('href="/incidents/' + r.id + '"'));
    assert(html.includes('id="case-' + r.id + '"'));
    assert.equal(html.includes('href="#case-' + r.id + '"'), rows.length>1);
    const incident=read("incidents/"+r.id+".html");
    assert(incident.includes('class=org-link href="/organisations/'+organisationSlug(org)+'"'));
  }
  if (rows.length > 1) assert(urls.includes(canonicalOrganisation(org)));
}
const expected = [
  "analysis",
  "global-indicators",
  ...analysis.map(item => "analysis/" + item.slug),
  "",
  "collections", "sectors/healthcare", "sectors/financial-services", "sectors/education",
  "topics/ransomware", "topics/vendor-breaches", "topics/pdpc-enforcement", "year/2026",
  "about",
  "newsroom",
  "methodology",
  "methodology/personal-harm",
  "research",
  "quarterly",
  "contribute",
  "guide",
  "read",
  "data",
  "notices",
  "sources",
  "patterns",
  "organisations",
  "impact",
].map((path) => origin + path);
assert.deepEqual(
  new Set(urls),
  new Set([
    ...expected,
    origin + noticeBriefPath,
    ...briefs.map((b) => origin + briefPath(b.quarter)),
    ...records.map(canonicalIncident),
    ...[...groups]
      .filter(([, rows]) => rows.length > 1)
      .map(([org]) => canonicalOrganisation(org)),
  ]),
);
assert(read("robots.txt").includes("Sitemap: " + origin + "sitemap.xml"));
const harmPath = "methodology/personal-harm";
// Keep edge analytics scripts out of the standalone article.
assert(
  read("_headers").includes(
    "/" +
      harmPath +
      "*\n  Cache-Control: public, max-age=0, must-revalidate, no-transform",
  ),
);
const harmPage = read(harmPath + ".html");
// WebKit applies script-src to the site's empty prefetch policy.
assert(harmPage.includes("script-src " + origin + "navigation.json;"));
assert(read("methodology.html").includes('href="' + origin + harmPath + '"'));
assert.equal(harmPage.match(/class="factor"/g)?.length, 4);
assert(
  harmPage.includes("SafeSG harm score v0.2") && harmPage.includes("100/100"),
);
for (const band of ["1–37", "38–62", "63–87", "88–100"])
  assert(harmPage.includes(">" + band + "<"), band);
assert(harmPage.includes("Insufficient information"));
assert(harmPage.includes("Group size doesn’t change the score."));
assert(harmPage.includes("They don’t add points to the score."));
assert(harmPage.includes('href="' + origin + 'incidents/SG-2010"'));
assert.doesNotMatch(
  harmPage,
  /research pilot|we’re testing|awaits independent review/i,
);
assert(
  harmPage.includes("14,200") && harmPage.includes("2,400 contacts separately"),
);
assert.doesNotMatch(
  harmPage,
  /<script(?! type="application\/ld\+json")|(?:ICON_|MARK\[|PUBLICFONT|SITEICON|__STYLE__|__METADATA__)/i,
);
assert.doesNotMatch(
  harmPage.split("<body")[1].replace('href="/harm.csv"', ""),
  /\b\d+%|calculator\.html|\.csv\b|internal\//i,
);
assert(
  harmPage.includes('href="/harm.csv"') &&
    harmPage.includes('href="/api/v2/harm.json"'),
);
const examples = [
  ...harmPage.matchAll(/href="[^"]*\/(releases\/[\d.-]+\/incidents\/SG-\d+)"/g),
];
assert.equal(examples.length, 1);
assert(examples[0][1].endsWith("/incidents/SG-2010"));
// The Worker resolves archived incident links through the per-ID index.
for (const [, path] of examples) {
  const [, version, , id] = path.split("/");
  const { variants, editions } = JSON.parse(
    read("releases/by-id/" + id + ".json"),
  );
  assert.equal(variants[editions[version]]?.id, id);
}
function checkCard(html, name) {
  const url = html.match(/property="og:image" content="([^"]+)"/)?.[1];
  assert(url?.startsWith(origin + "social/"), name);
  assert(html.includes('name="twitter:image" content="' + url + '"'), name);
  assert(html.includes('rel="apple-touch-icon"'), name);
  if (name.startsWith("incidents/"))
    assert(url.startsWith(origin + "social/" + name.split("/")[1] + "-"), name);
  const png = readFileSync("dist/" + url.slice(origin.length));
  assert.equal(png.toString("ascii", 1, 4), "PNG");
  assert.deepEqual(
    [png.readUInt32BE(16), png.readUInt32BE(20)],
    [1200, 630],
    name,
  );
}
const names = new Set();
for (const url of urls) {
  const name = url.slice(origin.length) || "index";
  const html = read(name + ".html").split("<script id=payload")[0];
  assert(html.includes('<link rel="canonical" href="' + url + '">'), name);
  checkCard(html, name);
  assert(!html.includes("noindex"), name);
  assert(html.includes("<h1"), name);
  assert(html.includes('type="application/rss+xml"'), name);
  const data = JSON.parse(
    html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1],
  );
  assert.equal(data.url, url);
  assert(data.description && data.name, name);
  assert(!names.has(data.name), name);
  names.add(data.name);
  if (name === "patterns") {
    assert(html.includes('href="/analysis/' + analysis[0].slug + '"'));
    assert(html.includes('href="/quarterly"'));
  }
  if (name.startsWith("analysis/")) {
    assert.equal(data["@type"], "Article");
    assert.equal(data.datePublished, analysis.find(item => name === "analysis/" + item.slug).date);
  }
  if (name === "data") {
    assert.equal(data["@type"], "Dataset");
    assert.equal(data.version, release.version);
    assert.equal(data.identifier, archive + "manifest.json");
    assert.equal(data.license, "https://creativecommons.org/licenses/by/4.0/");
    assert.deepEqual(
      data.distribution.map((item) => item.contentUrl),
      [archive + "incidents.csv", archive + "incidents.json"],
    );
  }
  if (name === "newsroom") {
    for (const field of ["disclosed", "occurred"]) {
      const n = records.filter((r) => r[field]).length;
      assert(html.includes("<b>" + n + "</b>"), field);
      if (field === "disclosed")
        assert(
          html.includes("<b>" + (records.length - n) + "</b>"),
          "PDPC fallback",
        );
    }
  }
  if (name === "research") {
    for (const b of briefs) {
      const zip = briefPath(b.quarter) + ".zip";
      assert(html.includes(zip));
      assert.equal(readFileSync("dist/" + zip).readUInt32LE(), 0x04034b50);
    }
  }
  if (name.startsWith("incidents/")) {
    const row = records.find((r) => canonicalIncident(r) === url);
    assert(
      html.includes('class="citation-text"') &&
        html.includes('href="' + url + '"') &&
        html.includes('href="' + archive + "incidents/" + row.id + '"'),
      name,
    );
    if (!row.disclosed) {
      assert(
        data.name.includes(
          row.regulatory.outcome === "Voluntary undertaking"
            ? "PDPC voluntary undertaking"
            : "PDPC decision",
        ),
        name,
      );
    } else {
      assert(
        data.name.includes(
          row.status === "Reported"
            ? "Possible data exposure reported"
            : "Data incident disclosed",
        ),
        name,
      );
    }
    assert(data.citation.length > 0, name);
    const stamp = sitemap.split("<loc>" + url + "</loc>")[1].split("</url>")[0];
    assert.equal(
      stamp,
      data.dateModified ? "<lastmod>" + data.dateModified + "</lastmod>" : "",
      name,
    );
  }
}
const rss = read("disclosures.xml");
const links = Array.from(
  rss.matchAll(/<item>.*?<link>(.*?)<\/link>/g),
  (m) => m[1],
);
const expectedRSS = records.filter((r) => r.disclosed).map(canonicalIncident);
assert.deepEqual(new Set(links), new Set(expectedRSS));
assert.equal(links.length, expectedRSS.length);
console.log(
  urls.length,
  "unique canonical pages and",
  links.length,
  "reviewed RSS disclosures",
);

// Verify actual static anchors, independent of the app's hash navigation.
const inbound = new Map(urls.map(url => [url, new Set()]));
const graph = new Map();
for (const url of urls) {
  const file = (url.slice(origin.length) || "index") + ".html";
  const html = read(file).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
  assert(!html.includes("__collection_plates__"), file);
  const edges = new Set();
  for (const [, href] of html.matchAll(/<a\b[^>]*?\shref="([^"]+)"/gi)) {
    const target = new URL(href, url);
    const page = target.origin + target.pathname;
    if (!inbound.has(page) || page === url) continue;
    edges.add(page);
    inbound.get(page).add(url);
  }
  graph.set(url, edges);
}
const reached = new Set([origin, ...graph.get(origin)]);
for (const url of [...reached])
  for (const next of graph.get(url)) reached.add(next);
assert.deepEqual([...graph.keys()].filter(url => !reached.has(url)), [], "More than two clicks from home");
for (const r of records) {
  const incoming = inbound.get(canonicalIncident(r));
  assert(incoming.has(origin + "read"), r.id + " missing from register");
  assert([...incoming].some(u => u.startsWith(origin + "incidents/")), r.id + " has no related incident link");
}
console.log("Within two clicks:", reached.size, "With a related incident link:", records.length);

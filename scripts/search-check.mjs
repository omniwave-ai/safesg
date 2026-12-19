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
const groups = organisations(records);
for (const [org, rows] of groups) {
  const html = read("organisations/" + organisationSlug(org) + ".html");
  assert(
    html.includes('rel="canonical" href="' + canonicalOrganisation(org) + '"'),
  );
  assert.equal(html.includes("noindex"), rows.length === 1);
  assert.equal(
    (html.match(/class=org-history>/g) || []).length >= rows.length,
    true,
  );
  for (const r of rows)
    assert(html.includes('href="../incidents/' + r.id + '.html"'));
  if (rows.length > 1) assert(urls.includes(canonicalOrganisation(org)));
}
const expected = [
  "",
  "about",
  "newsroom",
  "methodology",
  "methodology/personal-harm",
  "research",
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
const pilotPath = "methodology/personal-harm";
// Keep edge analytics scripts out of the standalone article.
assert(
  read("_headers").includes(
    "/" + pilotPath + "*\n  Cache-Control: public, max-age=0, must-revalidate, no-transform",
  ),
);
const pilot = read(pilotPath + ".html");
// WebKit applies script-src to the site's empty prefetch policy.
assert(pilot.includes("script-src " + origin + "navigation.json;"));
assert(read("methodology.html").includes('href="' + origin + pilotPath + '"'));
assert.equal(pilot.match(/class="factor"/g)?.length, 5);
assert(pilot.includes("Research pilot v0.1") && pilot.includes("90–100"));
assert(pilot.includes("14,200") && pilot.includes("2,400 contacts separately"));
assert.doesNotMatch(
  pilot,
  /<script(?! type="application\/ld\+json")|(?:ICON_|MARK\[|INTERFILE|__STYLE__|__METADATA__)/i,
);
assert.doesNotMatch(
  pilot.split("<body")[1],
  /\b\d+%|calculator\.html|\.csv\b|internal\//i,
);
const examples = [
  ...pilot.matchAll(/href="[^"]*\/(releases\/[\d.-]+\/incidents\/SG-\d+)"/g),
];
assert.equal(examples.length, 5);
// The Worker resolves archived incident links through the per-ID index.
for (const [, path] of examples) {
  const [, version, , id] = path.split("/");
  const { variants, editions } = JSON.parse(
    read("releases/by-id/" + id + ".json"),
  );
  assert.equal(variants[editions[version]]?.id, id);
}
const names = new Set();
for (const url of urls) {
  const name = url.slice(origin.length) || "index";
  const html = read(name + ".html").split("<script id=payload")[0];
  assert(html.includes('<link rel="canonical" href="' + url + '">'), name);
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

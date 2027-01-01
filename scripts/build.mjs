import { coverage } from "../src/coverage.js";
import { buildIndicators } from "./indicators.mjs";
import { buildAnalysis } from "./analysis.mjs";
import {checkNewsroom} from "./newsroom.mjs";
import {headline} from "../src/newsroom.js";
import { verifyMarks } from "./verify-marks.mjs";
import { exploreRegister } from "../src/pathways.js";
import { homeReading, readerIntro } from "../src/register-links.js";
import { collections } from "../src/collections.js";
import { collectionHTML } from "./web-pages.mjs";
import {loadNotes,validateNotes,publishNotes} from "./incident-context.mjs";
import { quarterlyHTML, quarterlyRSS } from "./newsletter.mjs";
import { buildMailArt } from "./mail-art.mjs";
import { buildSocial } from "./social.mjs";
import { validateHarmRelease } from "./harm-release.mjs";
import { publishHarm } from "./harm-scores.mjs";
import { buildNoticeBrief, noticeBriefPath } from "./notice-brief.mjs";
import { snapshot, briefCSV, briefHTML, briefPath } from "./quarterly.mjs";
import { buildChanges } from "./changes.mjs";
import { organisations } from "../src/public-data.js";
import { historyPage } from "../src/organisation.js";
import { incidentHeadline, organisationSlug, personalHarmPath } from "../src/pages.js";
import {
  canonicalIncident,
  metadata as pageMetadata,
  imageTags,
  searchFiles,
  sectionPreview,
  origin,
} from "./search.mjs";
import { timelineRow } from "../src/catalogue.js";
import { buildEditions } from "./editions.mjs";
import { researchFiles, briefBundle } from "./research-files.mjs";
import { indexEditions } from "./record-index.mjs";
import { buildApi } from "./api.mjs";
import { scannerFooter } from "../src/scanner.js";
import { healthHTML } from "../src/insights.js";
import { methodology } from "../src/impact-view.js";
import { noticeData, noticesPage } from "../src/notices.js";
import fs from "node:fs";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { build } from "esbuild";
import {
  records,
  merges,
  release,
  archive,
  schema,
  requests,
  health,
} from "./load.mjs";
import {
  esc,
  csv,
  evidenceCSV,
  revisionsCSV,
  timingCSV,
  geographyCSV,
  listingDate,
  impactCSV,
  select,
  format,
  fourWeeks,
  buckets,
} from "../src/model.js";
import { singaporeDay } from "../src/advisories.js";
import { recentEvents, discoveryPosition } from "../src/ticker.js";
import { timelineChart } from "../src/timeline-chart.js";
import { heading, incidentPath, story } from "../src/heading.js";
import { detail } from "../src/detail.js";
const read = (f) => fs.readFileSync(f, "utf8");
const icons = createRequire(import.meta.url)("@untitled-ui/icons-react");
const font = (f) =>
  "data:font/woff2;base64," +
  fs.readFileSync("node_modules/" + f).toString("base64");
const icon =
  "data:image/svg+xml;base64," +
  fs.readFileSync("src/favicon.svg").toString("base64");
const iconLink = '<link rel="icon" href="' + icon + '">';
const template = read("src/shell.html")
  .replace("SITEICON", icon)
  .replace("<title>", iconLink + "<title>");
const css = [
  "style",
  "indicators",
  "citation",
  "reference",
  "contribute",
  "incident",
  "customer-chart",
  "secondary",
  "publication",
  "newsroom",
]
  .map((n) => read("src/" + n + ".css"))
  .join("\n")
  .replace(
    "PUBLICFONT",
    font(
      "@fontsource-variable/public-sans/files/public-sans-latin-wght-normal.woff2",
    ),
  )
  .replace(
    "MONOFILE",
    font(
      "@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2",
    ),
  );
const script = async (marks) =>
  (
    await build({
      entryPoints: ["src/app.js"],
      plugins: marks
        ? [
            {
              name: "web-logos",
              setup(build) {
                build.onLoad({filter:/newsroom\.json$/},({path})=>({
                  contents:JSON.stringify(JSON.parse(read(path)),(k,v)=>["revision","original","reader","lead","advice"].includes(k)?undefined:v),loader:"json"
                }));
                build.onLoad({ filter: /brands\.json$/ }, () => ({
                  contents: JSON.stringify(marks),
                  loader: "json",
                }));
              },
            },
          ]
        : [],
      bundle: true,
      write: false,
      minify: true,
    })
  ).outputFiles[0].text;
const markup = (name) =>
  renderToStaticMarkup(
    createElement(icons[name], { width: 18, height: 18, "aria-hidden": true }),
  );
// A contributor can preview unfinished work. The editorial build must be complete.
if (fs.existsSync(".local/harm-review.json") || process.env.CI)
  validateHarmRelease(records, release.version);
checkNewsroom(records,release.through);
const notes=loadNotes();
validateNotes(records,notes);
const data = { release, records, merges };
const dir = "dist/";
fs.mkdirSync(dir + "incidents", { recursive: true });
// A withdrawn record must never remain addressable in a later build.
for (const name of fs.readdirSync(dir + "incidents")) {
  if (
    /^SG-[0-9]+\.html$/.test(name) &&
    !records.some((r) => name === r.id + ".html")
  )
    fs.unlinkSync(dir + "incidents/" + name);
}
const write = (p, t) => fs.writeFileSync(dir + p, t);
fs.mkdirSync(dir + "api/v2", { recursive: true });
const notesHash=publishNotes(records,release,notes,write);
const harm = publishHarm(write, records, release);
console.log("Organisation marks", await verifyMarks(records));
const logos = JSON.parse(read("src/brands.json"));
// Keep the welcome message in sync with each published register.
const recentDisclosures = records
  .filter(r => r.disclosed && r.disclosed.slice(0,10) <= release.through)
  .sort((a,b) => b.disclosed.localeCompare(a.disclosed) || b.id.localeCompare(a.id))
  .slice(0,3)
  .map(r => ({id:r.id,title:headline(r),disclosed:r.disclosed.slice(0,10)}));
fs.writeFileSync(dir + "welcome.json", JSON.stringify(recentDisclosures));
const hubs = collections(records);
const social = await buildSocial(dir, records, logos, hubs);
await buildMailArt(dir);
const metadata = (...args) => pageMetadata(social, ...args);
const recordNav = template
  .match(/<header>[\s\S]*?<\/header>/)[0]
  .replace('href="collections.html"', 'href="../collections.html"')
  .replace('href="global-indicators.html"', 'href="../global-indicators.html"')
  .replace('href="analysis.html"', 'href="../analysis.html"')
  .replace(/ICON_(\w+)/g, (_, name) => markup(name))
  .replace(
    /href="#([a-z]+)"/g,
    (_, path) =>
      `href="../${path === "register" ? "index.html" : path === "method" ? "methodology.html" : path + ".html"}"`,
  );
// The scoring method and worked example have their own permanent link.
fs.mkdirSync(dir + "methodology", { recursive: true });
write(
  personalHarmPath + ".html",
  read("src/personal-harm.html")
    .replace("__NAV__",()=>recordNav)
    .replace("__FOOT__",()=>scannerFooter(null,"",false,true).replace(/<div class="scan-row[\s\S]*?<nav class="foot-links"/,'<nav class="foot-links"'))
    .replace("</head>", iconLink + "</head>")
    .replace("__METADATA__", () => metadata(personalHarmPath))
    .replace("__STYLE__", () => css+"\n"+read("src/personal-harm.css"))
    .replace(/ICON_(\w+)/g, (_, name) => markup(name))
    .replace(/MARK\[([^\]]+)\]/g, (_, name) => logos[name].icon),
);
const marks = {};
fs.mkdirSync(dir + "marks", { recursive: true });
function hostedMark({ icon, dark, incident, variants, representation }) {
  const [, mime, body] = icon.match(
    /^data:image\/(png|x-icon|jpeg|webp);base64,(.+)$/,
  );
  const bytes = Buffer.from(body, "base64");
  const path =
    "marks/" +
    createHash("sha256").update(bytes).digest("hex").slice(0, 20) +
    "." +
    (mime === "x-icon" ? "ico" : mime);
  write(path, bytes);
  const credit = representation && { kind: representation.kind, name: representation.name };
  return { icon: path, dark, incident, representation: credit, variants: variants?.map(hostedMark) };
}
for (const [name, logo] of Object.entries(logos)) marks[name] = hostedMark(logo);
const json = (o) => JSON.stringify(o, null, 2) + "\n";
const clock = (
  await build({
    entryPoints: ["src/scan-clock.js"],
    bundle: true,
    write: false,
    minify: true,
  })
).outputFiles[0].text;
// Serve usable links even when the app never starts. Only the hosted app
// promotes these destinations to its existing in-page routes.
const hostedRoute = (_, route) => {
  const href =
    {
      register: "./",
      method: "methodology",
      archive: "read#archive",
    }[route] || route;
  return `href="${href}" data-route="${route}"`;
};
const footer = (id, view = "offline") => {
  let html = scannerFooter(health, id, false, !!id || view === "organisation");
  if (view === "web")
    html = html
      .replace(
        /<a href="#(guide|notices|sources|data|organisations)">/g,
        '<a href="$1">',
      )
      .replace(/href="#([a-z]+)"/g, hostedRoute);
  if (view === "reader")
    html = html.replace(
      /href="#(worklists|releases|organisations|api|guide|newsroom|research)"/g,
      'href="$1.html"',
    );
  if (!id && view === "offline")
    html = html.replace(
      'href="disclosures.xml"',
      'href="https://breaches.01-digital.com/disclosures.xml"',
    );
  return html + '<script id="scan-clock">' + clock + "</script>";
};
write("status.json", json({ site: "SafeSG", edition: release.version }));
// Site-specific rules prevent speculative requests for incident navigation.
// The host rejects speculative reads on this route even when the page is online.
write("navigation.json", json({ prefetch: [] }));
write(
  "_headers",
  `/marks/*
  Cache-Control: public, max-age=31536000, immutable
/*.csv
  Content-Type: text/csv; charset=utf-8
/research.xlsx
  Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet
  Content-Disposition: attachment; filename="research.xlsx"
/research.py
  Content-Type: text/plain; charset=utf-8
  Content-Disposition: attachment; filename="research.py"
/check_brief.py
  Content-Type: text/plain; charset=utf-8
  Content-Disposition: attachment; filename="check_brief.py"
/research.R
  Content-Type: text/plain; charset=utf-8
  Content-Disposition: attachment; filename="research.R"
/research.md
  Content-Type: text/markdown; charset=utf-8
/recent-events.json
  Cache-Control: no-store
/status.json
  Cache-Control: no-store
/${personalHarmPath}*
  Cache-Control: public, max-age=0, must-revalidate, no-transform
/offline
  X-Robots-Tag: noindex
/offline.html
  X-Robots-Tag: noindex
/releases/*
  X-Robots-Tag: noindex
/api/*
  X-Robots-Tag: noindex
/quarterly.xml
  Content-Type: application/rss+xml; charset=utf-8
/quarterly
  Content-Security-Policy: default-src 'none'; style-src 'self'; script-src 'self'; font-src 'self' data:; img-src 'self' data:; connect-src 'self'; frame-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'
/updates.xml
  Content-Type: application/rss+xml; charset=utf-8
/disclosures.xml
  Content-Type: application/rss+xml; charset=utf-8
/navigation.json
  Content-Type: application/speculationrules+json
/*
  Speculation-Rules: "/navigation.json"
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
`,
);
const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><atom:link href="${origin}disclosures.xml" rel="self" type="application/rss+xml"/><title>SafeSG · Public disclosures</title><link>https://breaches.01-digital.com/</link><description>${esc(release.coverage)}</description>
${select(records, release.through, { mode: "news" })
  .map(
    (r) =>
      `<item><title>${r.disclosed.slice(0, 10)} · ${esc(headline(r))}</title><link>${canonicalIncident(r)}</link><guid isPermaLink="false">urn:uuid:${r.uuid}</guid><description>${esc(r.summary)}</description>${r.disclosed.includes("T") ? "<pubDate>" + new Date(r.disclosed).toUTCString() + "</pubDate>" : ""}</item>`,
  )
  .join("\n")}
</channel></rss>\n`;
const outputs = {
  "notices.json": json(noticeData(records)),
  "incidents.json": json(data),
  "incidents.csv": csv(records),
  "evidence.csv": evidenceCSV(records),
  "health.json": json(health),
  "revisions.csv": revisionsCSV(records),
  "intervals.csv": timingCSV(records),
  "impact.csv": impactCSV(records),
  "geography.csv": geographyCSV(records),
  "publications.json": json(archive),
  "schema.json": json(schema),
  "disclosures.xml": rss,
};
const checksums = {};
for (const [f, t] of Object.entries(outputs)) {
  checksums[f] = createHash("sha256").update(t).digest("hex");
}
const manifest = json({
  ...release,
  records: records.length,
  sha256: checksums,
});
const { editions, modified } = buildEditions({
  ...outputs,
  "manifest.json": manifest,
});
const { history, editionChanges, updates } = buildChanges(editions);
const { citations, csv: sourceLog } = history.publish(records, JSON.parse(read("data/source-checks.json")));
write("source-history.csv", sourceLog);
write("updates.xml", updates);
write("releases/changes.json", JSON.stringify(editionChanges));
buildApi({ ...data, requests });
const readerEditions = indexEditions(editions);
researchFiles(write, records, release);
write("check_brief.py", read("scripts/check_brief.py"));
write(
  "citation-copy.js",
  (
    await build({
      entryPoints: ["src/citation-copy.js"],
      bundle: true,
      write: false,
      minify: true,
    })
  ).outputFiles[0].text,
);
for (const [name, bytes] of Object.entries(outputs)) write(name, bytes);
write("manifest.json", manifest);
write("style.css", css);
fs.mkdirSync(dir + "analysis", { recursive: true });
buildIndicators(write, metadata, recordNav, footer("", "organisation"), iconLink);
await buildAnalysis(write, metadata, recordNav, footer("", "organisation"), iconLink);
write("quarterly.css", read("src/quarterly.css"));
write("quarterly.js", read("src/quarterly.js"));
write("quarterly.xml", quarterlyRSS());
write("quarterly.html", quarterlyHTML({
  metadata: metadata("quarterly").replace("https://breaches.01-digital.com/apple-touch-icon.png","/apple-touch-icon.png") + iconLink,
  header: recordNav.replace('class="quarterly-link"', 'class="quarterly-link" aria-current="page"'),
  footer: footer("", "organisation").replace(/<script id="scan-clock">[\s\S]*?<\/script>/, '<script src="/quarterly-clock.js" defer></script>'),
}));
write("quarterly-clock.js",clock);
write("favicon.svg", read("src/favicon.svg"));
const fallback = select(records, release.through, { mode: "listed" })
  .map(
    (r) =>
      `<a class="index-story" href="incidents/${r.id}.html"><small>${format(listingDate(r))} · ${r.disclosed ? "Disclosed" : "PDPC publication"}</small><span>${esc(incidentHeadline(r))}</span></a>`,
  )
  .join("");
const briefs = JSON.parse(read("data/briefs.json"));
const reportFiles = new Set([noticeBriefPath]);
fs.mkdirSync(dir + "reports", { recursive: true });
buildNoticeBrief(write, footer("", "organisation"), recordNav);
for (const copy of briefs) {
  const report = snapshot(copy.edition, copy.quarter);
  const route = briefPath(report.quarter);
  if (
    copy.disclosures !== report.disclosures ||
    copy.listings !== report.listings
  )
    throw Error("Reconcile the quarterly headline with its frozen edition");
  if (reportFiles.has(route)) throw Error("Duplicate quarterly brief");
  reportFiles.add(route);
  write(route + ".html", briefHTML(report, copy, footer("", "organisation"), recordNav));
  write(route + ".csv", briefCSV(report));
  write(route + ".zip", briefBundle(copy.quarter));
  if (copy.quarter === "2026-Q4") write(route + "-newsroom.md", read("data/2026-q4-newsroom.md"));
  // Keep earlier figures reproducible when a brief receives a correction.
  const versions = new Set([report.edition]);
  for (const entry of copy.previous ?? []) {
    if (versions.has(entry.edition) || !entry.note?.trim())
      throw Error("Invalid previous brief or missing change note");
    versions.add(entry.edition);
    const old = snapshot(entry.edition, copy.quarter);
    fs.mkdirSync(dir + "reports/" + old.edition, { recursive: true });
    write(
      "reports/" + old.edition + "/" + copy.quarter.toLowerCase() + ".csv",
      briefCSV(old),
    );
  }
}
for (const file of fs.readdirSync(dir + "reports")) {
  if (
    /^\d{4}-q[1-4]\.(html|csv|zip)$/.test(file) &&
    !reportFiles.has("reports/" + file.split(".")[0])
  )
    fs.unlinkSync(dir + "reports/" + file);
}
const orgGroups = organisations(records);
const paths = new Set();
fs.mkdirSync(dir + "organisations", { recursive: true });
const relativeMark = (mark) => ({ ...mark, icon: "../" + mark.icon, variants: mark.variants?.map(relativeMark) });
const historyMarks = Object.fromEntries(
  Object.entries(marks).map(([k, v]) => [k, relativeMark(v)]),
);
for (const [name, rows] of orgGroups) {
  const slug = organisationSlug(name);
  if (!slug || paths.has(slug))
    throw Error("Missing or duplicate organisation path for " + name);
  paths.add(slug);
  const history = historyPage(orgGroups, rows, {
    notes,
    edition: release.version,
    back: "../organisations.html",
    standalone: true,
    marks: historyMarks,
    incident: (r) => "../incidents/" + r.id + ".html",
    organisation: (r) => organisationSlug(r.organisation) + ".html",
  });
  write(
    "organisations/" + slug + ".html",
    `<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">${metadata("organisation", null, null, rows)}${rows.length === 1 ? '<meta name="robots" content="noindex">' : ""}${iconLink}<link rel=stylesheet href="../style.css">${recordNav}<main class=wrap><article class=library>${history}</article></main>${footer("", "organisation")}</html>`,
  );
}
for (const file of fs.readdirSync(dir + "organisations")) {
  if (/^[a-z0-9-]+\.html$/.test(file) && !paths.has(file.slice(0, -5)))
    fs.unlinkSync(dir + "organisations/" + file);
}
for (const r of records)
  write(
    "incidents/" + r.id + ".html",
    `<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">${metadata("incident", r, modified.get(r.id))}${iconLink}<link rel=stylesheet href="../style.css">${recordNav}<article class="wrap detail"><a class="return" href="../index.html">← Back to SafeSG timeline</a>${detail(
      r,
      release.version,
      records,
      citations[r.id],
      notes[r.id],
      historyMarks,
    )
      .replace(/href="#(SG-\d+)"/g, 'href="../incidents/$1.html"')
      .replaceAll(
        `href="#organisations?id=${r.id}"`,
        `href="../organisations/${organisationSlug(r.organisation)}.html"`,
      )
      .replaceAll('href="#method"', 'href="../methodology"')
      .replaceAll('href="#guide"', 'href="../guide.html"')
      .replace(/href="#(?!(?:affected|case-dates|record-evidence)")/g, 'href="../index.html#')}<div class="downloads"><a href="../api/v1/incidents/${r.id}.json" download>Download record (JSON)</a></div></article>${footer(r.id)}</html>`,
  );
for (const m of merges)
  write(
    "incidents/" + m.id + ".html",
    `<!doctype html><html lang=en><meta charset=utf-8><title>Record merged · SafeSG</title><meta name="robots" content="noindex"><meta http-equiv="refresh" content="0;url=${m.into}.html"><p>${esc(m.reason)} <a href="${m.into}.html">Open ${m.into}</a></p></html>`,
  );
const notices =
  read("LICENSE") +
  "\n" +
  read("LICENSE-DATA.md") +
  "\n" +
  [
    "@fontsource-variable/public-sans/LICENSE",
    "@fontsource/jetbrains-mono/LICENSE",
    "@fontsource/gelasio/LICENSE",
    "motion/LICENSE.md",
    "motion-utils/LICENSE.md",
    "motion-dom/LICENSE.md",
    "framer-motion/LICENSE.md",
  ]
    .map((p) => p + "\n" + read("node_modules/" + p))
    .join("\n") +
  "\n@untitled-ui/icons-react MIT © Devias IO\n" +
  read("node_modules/motion/LICENSE.md").replace(
    /Copyright.*$/m,
    "Copyright Devias IO",
  );
write(
  "THIRD-PARTY.txt",
  notices +
    "\nWebsite and app icons for identification only. Marks remain with their owners.\n" +
    "Singapore Police Force cover · https://www.police.gov.sg/images/spf/spf-images/home/singapore-police-force-crest.png?sfvrsn=a4fe0d94_1\n" +
    Object.entries(logos).flatMap(([name, logo]) => [logo, ...(logo.variants || [])].map(x => [name + (x.incident ? " " + x.incident : ""), x]))
      .map(
        ([name, x]) => name + (x.representation ? " · " + x.representation.name : "") + " · " + x.source + (x.page ? " · " + x.page : ""),
      )
      .join("\n") +
    "\n",
);
// Fragment targets keep the same footer usable with JavaScript disabled.
const staticLinks = (markup) =>
  markup
    .replace(/href="#(SG-\d+)(?:\?[^"]*)?"/g, 'href="incidents/$1.html"')
    .replaceAll('href="#guide"', 'href="guide.html"')
    .replace(
      /href="#(register|patterns|impact)(?:\?[^"]*)?"/g,
      'href="#register"',
    );
const registerLead = `<h1>Singapore data breaches</h1><p>${records.length} recorded incidents · Through ${format(release.through)}</p>`;
const offline = `<noscript>
<section id="register">${registerLead}${fallback}</section>
<article id="notices">${staticLinks(noticesPage(records, release.through))}</article>
<article id="sources"><h1>Sources &amp; coverage</h1><p>${records.length} incidents · Through ${format(release.through)}</p><h2>How we count</h2><p>The timeline uses the public disclosure date for ${records.filter((r) => r.disclosed).length} incidents and the PDPC publication date for the rest.</p>${healthHTML(health, null)}<p><a href="#register">Find an incident →</a></p></article>
<article id="method">${staticLinks(methodology)}</article>
<article id="data"><h1>Open data</h1><p>Personal harm scores · <a href="harm.csv">CSV</a> · <a href="api/v2/harm.json">JSON</a></p><p>${records.length} incidents through ${release.through} SGT · <a href="incidents.csv">Download CSV</a> · <a href="incidents.json">Download JSON</a></p>
<p>Original data and documentation <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> · <a href="https://github.com/omniwave-ai/safesg">Code and attribution</a></p></article>
<article id="contribute"><h1>Suggest a correction</h1><p>Include the SG identifier, the change and a public source. Leave out personal information and leaked files. <a href="https://github.com/omniwave-ai/safesg/blob/main/CONTRIBUTING.md">Contribution guide →</a></p></article>
</noscript>`;
// Serve real record links before scripting starts, including on a failed start.
const recent = select(records, release.through, {
  mode: "listed",
  period: fourWeeks,
});
const today = singaporeDay();
const news = recentEvents(records, today);
write("recent-events.json", JSON.stringify({edition:release.version, items:news}));
const discoveryAfter = discoveryPosition(recent, today);
const first = heading(records, format(release.through), news, false, marks, true, true);
// The date summary and counts reserve the same space as the enhanced controls.
const daily = buckets(recent, release.through, "listed", fourWeeks);
const groups = Map.groupBy(recent.slice(0, 25), (r) =>
  listingDate(r).slice(0, 7),
);
const starter = `<div id="starter">${first}
<details class="timeline-panel"><summary class="timeline-heading">View activity chart</summary>
<div class="switch"><div class="static-period">4 weeks</div></div>
<div id="chart">${timelineChart(daily, { through: release.through, mode: "listed", period: fourWeeks, interactive: false })}</div>
</details><div class="first-load"><a href="read#register">Browse all incidents →</a><a href="${origin}methodology/personal-harm">How we assess harm</a></div>
<div class="static-summary">${recent.length} ${recent.length === 1 ? "incident" : "incidents"} in 4 weeks</div>
<div class="initial-list">${
  [...groups]
    .map(([month, rows]) => {
      const name = new Date(month + "-01T00:00:00Z").toLocaleDateString(
        "en-GB",
        { month: "long", year: "numeric", timeZone: "UTC" },
      );
      const count = recent.filter((r) =>
        listingDate(r).startsWith(month),
      ).length;
      return `<section><h2 class="week">${name} <span>${count} ${count === 1 ? "incident" : "incidents"}</span></h2>${rows.map((r, i) => `<a class="item" href="${incidentPath(r)}">${story(r, { eager: i < 2, library: marks })}</a>${r === recent[discoveryAfter-1] ? exploreRegister(records, release.through) : ""}`).join("")}</section>`;
    })
    .join("") || "<p>No entries recorded for these four weeks.</p>"
}</div>${homeReading()}</div>`;
const complete = {
  notes,
  citations,
  harm,
  editionChanges,
  ...data,
  editions: readerEditions,
  archive,
  schema,
  requests,
  health,
  rss,
  checksums,
};
const shell = (view) =>
  template
    .replace("STYLE", () => css)
    .replace("SITE_FOOTER", () => footer("", view));
const iconsIn = (s) => s.replace(/ICON_(\w+)/g, (_, n) => markup(n));
const pageHTML = (fallback, payload, js) =>
  iconsIn(
    shell(payload.compact ? "web" : "offline").replace(
      "FALLBACK",
      () => fallback,
    ),
  )
    .replace("PAYLOAD", () =>
      JSON.stringify(payload).replaceAll("<", "\\u003c"),
    )
    .replace("SCRIPT", () =>
      js.replace(/ICON_(\w+)/g, (_, n) => markup(n).replaceAll('"', '\\"')),
    );
write(
  "offline.html",
  pageHTML(offline, complete, await script()).replaceAll(
    'href="collections.html"', 'href="https://breaches.01-digital.com/collections"',
  ).replace(/<header>[\s\S]*?<\/header>/, header =>
    header.replaceAll('href="/', 'href="' + origin),
  ).replace(
    "<title>",
    '<meta name="robots" content="noindex"><title>',
  ) +
    "\n<!-- " +
    read("dist/THIRD-PARTY.txt").replaceAll("--", "—") +
    " -->",
);
// The offline file needs .html links. Hosted reader and starter links can
// point straight at the canonical route, even before JavaScript runs.
const hostedLinks = (markup) =>
  markup.replace(
    /href="(incidents\/SG-\d+|organisations\/[a-z0-9-]+|[a-z]+)\.html(?=["#?])/g,
    'href="$1',
  );
const publicationIndex = `<article id="archive"><h1>PDPC index</h1>
<p>Dates show when the PDPC published each outcome. One decision can cover several incidents. A finding that an organisation complied with the PDPA does not rule out a data incident. <a href="publications.json" download>Download the index (JSON)</a></p>
<ul>${archive
  .map(
    (item) =>
      `<li>${format(item.published)} · <a href="${esc(item.url)}">${esc(item.subject)}</a> · ${esc(item.type)}</li>`,
  )
  .join("")}</ul></article>`;
write(
  "read.html",
  hostedLinks(
    iconsIn(
      shell("reader")
        .split("<script id=payload")[0]
        .replace(/<title>.*?<\/title>/, () => metadata("read"))
        .replace(
          "FALLBACK",
          () =>
            `<section id="register">${readerIntro(records.length,format(release.through))}${fallback}</section>` +
            publicationIndex + `<nav class="index-routes" aria-label="Register resources">
              <a id="notices" href="/notices">Find a notice →</a>
              <a id="sources" href="/sources">Sources →</a>
              <a id="method" href="/methodology">Methodology →</a>
              <a id="data" href="/data">Open data →</a>
              <a id="contribute" href="/contribute">Suggest a correction →</a>
            </nav>`,
        )
        .replaceAll('href="#method"', 'href="methodology"')
        .replace(/href="#(about|patterns|impact|releases|research|guide|newsroom|notices|sources|data|contribute)"/g, 'href="$1"'),
    ),
  ),
);
// Keep full articles out of the timeline bundle. Static and offline pages
// already contain their copy. The hosted reader fetches it on first use.
const articles = JSON.stringify(Object.fromEntries(
  Object.entries(JSON.parse(read("src/newsroom.json"))).map(
    ([id, { lead, advice, reader }]) => [id, { lead, advice, reader }],
  ),
));
const articlesHash = createHash("sha256").update(articles).digest("hex");
fs.mkdirSync(dir+"ui",{recursive:true});
write("ui/articles-" + articlesHash + ".json", articles);
const web = {
  coverage: coverage(records),
  articlesHash,
  notesHash,
  citations,
  harm,
  release,
  merges,
  records: records.map(timelineRow),
  editions: readerEditions,
  requests,
  health,
  checksums,
  compact: true,
  base: editions.find((e) => e.version === release.version)?.path || "",
};
const hostedJS =
  'for(const a of document.querySelectorAll("header [data-route], footer [data-route]"))a.href="#"+a.dataset.route;' +
  (await script(marks));
// Cache the application separately from the changing register. Offline remains self-contained.
const appCode = hostedJS.replace(/ICON_(\w+)/g, (_, n) => markup(n).replaceAll('"', '\\"'));
const appPath = "ui/app-" + createHash("sha256").update(appCode).digest("hex").slice(0,16) + ".js";
fs.mkdirSync(dir+"ui",{recursive:true});
write(appPath,appCode);
for (const route of reportFiles) {
  const file = route + ".html";
  write(
    file,
    read(dir + file).replace(
      "</title>",
      "</title>" +
        iconLink +
        imageTags(social.get("research"), "SafeSG research"),
    ),
  );
}
write("collections.css", read("src/collections.css"));
for (const hub of hubs) {
  const key = hub.path.slice(1);
  if (key.includes("/")) fs.mkdirSync(dir + key.split("/")[0], {recursive:true});
  const meta = metadata(key, null, null, null, release, hub);
  write(key + ".html", collectionHTML(hub, meta, recordNav, footer("", "organisation"), iconLink));
}
searchFiles(write, records, release, modified, [...reportFiles], hubs);
for (const page of [
  "index",
  "guide",
  "patterns",
  "about",
  "sources",
  "impact",
  "notices",
  "data",
  "releases",
  "organisations",
  "worklists",
  "api",
  "newsroom",
  "methodology",
  "research",
  "contribute",
]) {
  const hash =
    page === "index" ? "" : page === "methodology" ? "#method" : "#" + page;
  const init = `<script>if(location.protocol==="file:")location.replace("offline.html"+(location.hash||"${hash}"));else if(!location.hash&&"${hash}")history.replaceState(null,"","${hash}")</script>`;
  const key = page === "index" ? "register" : page;
  const preview =
    page === "index"
      ? starter
      : '<article id="starter">' +
        hostedLinks(sectionPreview(key, records, release)) +
        "</article>";
  const site = pageHTML(preview, web, "").replace("<script></script></html>", `<script src="/${appPath}"></script></html>`)
    .replace(/<title>.*?<\/title>/, () =>
      metadata(key, null, null, null, release) +
      (page === "index" ? '<meta name="msvalidate.01" content="9082FC0091B1C79E6638F89D990B6990" />' : ""),
    )
    .replace(
      /<header>.*?<\/header>/s,
      (header) => init + header.replace(/href="#([a-z]+)"/g, hostedRoute),
    );
  write(page + ".html", page==="index"?site.replace("<header>",'<body data-view="register"><header>'):site);
}
await (await import("./design.mjs")).design(dir,records);
console.log("Built", records.length, "incidents.", Object.values(checksums)[0]);

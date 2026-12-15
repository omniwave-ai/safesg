import { buildEditions } from "./editions.mjs";
import { buildApi } from "./api.mjs";
import { scannerFooter, scanWarning } from "../src/scanner.js";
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
  impactCSV,
  select,
} from "../src/model.js";
import { detail } from "../src/detail.js";
const read = (f) => fs.readFileSync(f, "utf8");
const icons = createRequire(import.meta.url)("@untitled-ui/icons-react");
const font = (f) =>
  "data:font/woff2;base64," +
  fs.readFileSync("node_modules/" + f).toString("base64");
const css = read("src/style.css")
  .replace(
    "INTERFILE",
    font("@fontsource-variable/inter/files/inter-latin-standard-normal.woff2"),
  )
  .replace(
    "MONOFILE",
    font(
      "@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2",
    ),
  );
const js = (
  await build({
    entryPoints: ["src/app.js"],
    bundle: true,
    write: false,
    minify: true,
  })
).outputFiles[0].text;
const markup = (name) =>
  renderToStaticMarkup(
    createElement(icons[name], { width: 18, height: 18, "aria-hidden": true }),
  );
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
const json = (o) => JSON.stringify(o, null, 2) + "\n";
const clock = (
  await build({
    entryPoints: ["src/scan-clock.js"],
    bundle: true,
    write: false,
    minify: true,
  })
).outputFiles[0].text;
const footer = (id) =>
  scannerFooter(health, id) + '<script id="scan-clock">' + clock + "</script>";
write("status.json", json({ site: "SafeSG", edition: release.version }));
// Site-specific rules prevent speculative requests for incident navigation.
// The host rejects speculative reads on this route even when the page is online.
write("navigation.json", json({ prefetch: [] }));
write(
  "_headers",
  `/status.json
  Cache-Control: no-store
/navigation.json
  Content-Type: application/speculationrules+json
/*
  Speculation-Rules: "/navigation.json"
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
`,
);
const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>SafeSG · Public disclosures</title><link>https://breaches.01-digital.com/</link><description>${esc(release.coverage)}</description>
${select(records, release.through, { mode: "news" })
  .map(
    (r) =>
      `<item><title>${r.disclosed.slice(0, 10)} · ${esc(r.title)}</title><link>${esc(r.citations.disclosed)}</link><guid isPermaLink="false">urn:uuid:${r.uuid}</guid><description>${esc(r.summary)}</description>${r.disclosed.includes("T") ? "<pubDate>" + new Date(r.disclosed).toUTCString() + "</pubDate>" : ""}</item>`,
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
const editions = buildEditions({ ...outputs, "manifest.json": manifest });
buildApi({ ...data, requests });
for (const [name, bytes] of Object.entries(outputs)) write(name, bytes);
write("manifest.json", manifest);
write("style.css", css);
const fallback = ["news", "pdpc"]
  .map(
    (mode) =>
      "<h2>" +
      (mode === "news" ? "Public disclosures" : "PDPC publications") +
      "</h2>" +
      select(records, release.through, { mode })
        .map(
          (r) =>
            "<p>" +
            (mode === "news"
              ? r.disclosed.slice(0, 10)
              : r.regulatory.published) +
            ' · <a href="incidents/' +
            r.id +
            '.html">' +
            esc(r.title) +
            "</a></p>",
        )
        .join(""),
  )
  .join("");
for (const r of records)
  write(
    "incidents/" + r.id + ".html",
    `<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>${esc(r.organisation)} · SafeSG</title><link rel=stylesheet href="../style.css"><article class="wrap detail"><a href="../index.html">← SafeSG · Research edition</a>${detail(r).replaceAll('href="#', 'href="../index.html#')}<p>Partial coverage · Through ${release.through} SGT</p></article>${footer(r.id)}</html>`,
  );
for (const m of merges)
  write(
    "incidents/" + m.id + ".html",
    `<!doctype html><html lang=en><meta charset=utf-8><title>Record merged · SafeSG</title><meta http-equiv="refresh" content="0;url=${m.into}.html"><p>${esc(m.reason)} <a href="${m.into}.html">Open ${m.into}</a></p></html>`,
  );
const notices =
  read("LICENSE") +
  "\n" +
  read("LICENSE-DATA.md") +
  "\n" +
  [
    "@fontsource-variable/inter/LICENSE",
    "@fontsource/jetbrains-mono/LICENSE",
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
    Object.entries(JSON.parse(read("src/brands.json")))
      .map(
        ([name, x]) => name + " · " + x.source + (x.page ? " · " + x.page : ""),
      )
      .join("\n") +
    "\n",
);
// Fragment targets keep the same footer usable with JavaScript disabled.
const staticLinks = (markup) =>
  markup
    .replace(/href="#(SG-\d+)(?:\?[^"]*)?"/g, 'href="incidents/$1.html"')
    .replace(
      /href="#(register|patterns|impact)(?:\?[^"]*)?"/g,
      'href="#register"',
    );
const offline = `<noscript>
<section id="register"><h1>Singapore’s breach timeline</h1><p>${esc(release.coverage)}</p>${scanWarning(health)}${fallback}</section>
<article id="notices">${staticLinks(noticesPage(records, release.through))}</article>
<article id="sources"><h1>Sources &amp; coverage</h1><p>${esc(release.coverage)}</p>${healthHTML(health, null)}<p>Each incident lists its original sources. <a href="#register">Find an incident →</a></p></article>
<article id="method">${staticLinks(methodology)}</article>
<article id="data"><h1>Open data</h1><p>${records.length} incidents through ${release.through} SGT · <a href="incidents.csv">Download CSV</a> · <a href="incidents.json">Download JSON</a></p>
<p>Original data and documentation <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> · <a href="https://github.com/omniwave-ai/safesg">Code and attribution</a></p></article>
<article id="contribute"><h1>Suggest a correction</h1><p>Include the SG identifier, the change and a public source. Leave out personal information and leaked files. <a href="https://github.com/omniwave-ai/safesg/blob/main/CONTRIBUTING.md">Contribution guide →</a></p></article>
</noscript>`;
const html = read("src/shell.html")
  .replace(/ICON_(\w+)/g, (_, n) => markup(n))
  .replace("STYLE", () => css)
  .replace("FALLBACK", () => offline)
  .replace("SITE_FOOTER", () => footer())
  .replace("PAYLOAD", () =>
    JSON.stringify({
      ...data,
      editions,
      archive,
      schema,
      requests,
      health,
      rss,
      checksums,
    }).replaceAll("<", "\\u003c"),
  )
  .replace("SCRIPT", () =>
    js.replace(/ICON_(\w+)/g, (_, n) => markup(n).replaceAll('"', '\\"')),
  );
const site =
  html +
  "\n<!-- " +
  read("dist/THIRD-PARTY.txt").replaceAll("--", "—") +
  " -->";
write("index.html", site);
for (const page of [
  "impact",
  "notices",
  "data",
  "releases",
  "organisations",
  "worklists",
  "api",
])
  write(
    page + ".html",
    site.replace(
      "<script id=payload",
      '<script>if(!location.hash)history.replaceState(null,"","#' +
        page +
        '")</script><script id=payload',
    ),
  );
console.log("Built", records.length, "incidents.", Object.values(checksums)[0]);

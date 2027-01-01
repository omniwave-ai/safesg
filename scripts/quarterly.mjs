import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { unpack } from "./editions.mjs";
import {
  esc,
  format,
  listingDate,
  shift,
  tableCSV,
  countLabel,
} from "../src/model.js";
import { canonicalIncident, origin } from "../src/pages.js";
import { singaporeDay } from "../src/advisories.js";

export function quarterDates(key) {
  if (!/^\d{4}-Q[1-4]$/.test(key)) throw Error("Invalid quarter");
  const [year, q] = key.split("-Q").map(Number);
  const boundary = (i) =>
    new Date(Date.UTC(year, 3 * (q - 1) + i, 1)).toISOString().slice(0, 10);
  const months = [0, 1, 2].map((i) => boundary(i).slice(0, 7));
  const start = boundary(0),
    end = shift(boundary(3), -1);
  const month = (d) =>
    new Date(d + "T00:00:00Z").toLocaleString("en-GB", {
      month: "long",
      timeZone: "UTC",
    });
  return {
    months,
    start,
    end,
    period: `${month(start)}–${month(end)} ${year}`,
  };
}
export function quarterly(records, release, quarter) {
  const { months, start, end, period } = quarterDates(quarter);
  if (release.through < end) throw Error("Edition does not cover this quarter");
  const inside = (d) => !!d && d >= start && d <= end;
  const items = records
    .map((r) => {
      const disclosed = r.disclosed?.slice(0, 10),
        published = r.regulatory?.published,
        listed = listingDate(r);
      if (!inside(disclosed) && !inside(published)) return null;
      return {
        id: r.id,
        organisation: r.organisation,
        status: r.status,
        disclosed,
        disclosure_source: r.citations.disclosed,
        pdpc_published: published,
        pdpc_source: r.regulatory?.publication_url,
        pdpc_notified: r.regulatory?.notified_pdpc,
        occurred: r.occurred?.slice(0, 10),
        listed,
        listed_by: disclosed ? "Public disclosure" : "PDPC publication",
        in_disclosures: inside(disclosed),
        in_publications: inside(published),
        in_timeline: inside(listed),
        record: canonicalIncident(r),
      };
    })
    .filter(Boolean)
    .sort(
      (a, b) => b.listed.localeCompare(a.listed) || a.id.localeCompare(b.id),
    );
  const news = items.filter((r) => r.in_disclosures);
  const pdpc = items.filter((r) => r.in_publications);
  const timeline = items.filter((r) => r.in_timeline);
  const counts = months.map((month) => {
    const group = timeline.filter((r) => r.listed.startsWith(month));
    const n = group.filter((r) => r.in_disclosures).length;
    return {
      month,
      disclosed: n,
      fallbacks: group.length - n,
      total: group.length,
    };
  });
  return {
    quarter,
    period,
    start,
    end,
    edition: release.version,
    disclosures: news.length,
    reported: news.filter((r) => r.status === "Reported").length,
    publications: new Set(pdpc.map((r) => r.pdpc_source)).size,
    pdpc_ids: pdpc.length,
    overlap: pdpc.filter((r) => r.in_disclosures).length,
    listings: timeline.length,
    fallbacks: timeline.length - news.length,
    started: timeline.filter((r) => inside(r.occurred)).length,
    unknown: timeline.filter((r) => !r.occurred).length,
    counts,
    items,
  };
}
export const briefPath = (key) => "reports/" + key.toLowerCase();
export function snapshot(edition, quarter) {
  if (!/^\d{4}-\d\d-\d\d\.[1-9]\d*$/.test(edition))
    throw Error("Invalid edition");
  const { files } = unpack("data/editions/" + edition + ".json.gz");
  const { records, release } = JSON.parse(files["incidents.json"]);
  return quarterly(records, release, quarter);
}
export function briefCSV(report) {
  const keys = [
    "id",
    "organisation",
    "status",
    "disclosed",
    "disclosure_source",
    "pdpc_published",
    "pdpc_source",
    "pdpc_notified",
    "occurred",
    "listed",
    "listed_by",
    "in_disclosures",
    "in_publications",
    "in_timeline",
    "record",
  ];
  return tableCSV([
    ["quarter", "edition", ...keys],
    ...report.items.map((r) => [
      report.quarter,
      report.edition,
      ...keys.map((k) => r[k]),
    ]),
  ]);
}
export function briefHTML(report, copy, footer, nav="") {
  const {
    period,
    quarter,
    edition,
    items,
    counts,
    disclosures,
    reported,
    publications,
    pdpc_ids,
    overlap,
    listings,
    fallbacks,
    started,
    unknown,
  } = report;
  const url = origin + briefPath(quarter);
  const name = "Singapore data breaches · " + period;
  const extended = Boolean(copy.reconciliation);
  const description = copy.headline + (copy.headline.endsWith("?") ? " " : ". ") + copy.analysis;
  const editionBase = "../releases/" + edition + "/";
  const peak = Math.max(1, ...counts.map((c) => c.total));
  const example = items.find((i) => i.id === copy.example);
  if (copy.example && !example) throw Error("Unknown example");
  const data = {
    "@context": "https://schema.org",
    "@type": "Report",
    name,
    url,
    description,
    author: { "@type": "Organization", name: "SafeSG" },
    isBasedOn: origin + "releases/" + edition + "/incidents.json",
    temporalCoverage: report.start + "/" + report.end,
  };
  const dateLink = (day, link) => `<a href="${esc(link)}">${format(day)} ↗</a>`;
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <title>${esc(name)} · SafeSG</title><meta name="description" content="${esc(description)}">
 <link rel="canonical" href="${url}"><link rel="icon" href="../favicon.svg"><link rel="stylesheet" href="../style.css">
 <link rel="alternate" type="application/rss+xml" title="SafeSG updates" href="../updates.xml">
 <script type="application/ld+json">${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
 ${nav}<main class="wrap"><article class="library brief">
 <a class="return" href="../research.html">← Research</a>
 <p class="k">Quarterly brief · ${period}</p>
 <h1>${esc(copy.headline)}</h1><p>${esc(copy.analysis)}</p>
 <figure class="brief-figure"><figcaption><b>Timeline listings</b><span><i></i>Disclosure <i></i>PDPC date</span></figcaption>
 ${counts.map((c) => `<div class="brief-bar"><span>${new Date(c.month + "-01T00:00:00Z").toLocaleString("en-GB", { month: "short", timeZone: "UTC" })}</span><span aria-hidden="true"><i style="width:${(100 * c.disclosed) / peak}%"></i><i style="width:${(100 * c.fallbacks) / peak}%"></i></span><b>${c.total}</b><small>${c.disclosed} by disclosure · ${c.fallbacks} by PDPC date</small></div>`).join("")}
 </figure>
 <h2>${esc(copy.monthHeading || "When did the incidents happen?")}</h2>
 <p>${copy.monthNote ? esc(copy.monthNote) : `The saved edition dates ${started} of the ${listings} incidents to this quarter and ${listings - started - unknown} to an earlier period. It gives no start date for ${unknown}. These records cannot tell us how many breaches occurred across Singapore.`}</p>
 ${example ? `<p>${esc(copy.exampleText)} <a href="../incidents/${example.id}.html">See ${esc(example.organisation)} →</a></p>` : ""}
 <h2>Check the evidence</h2>
 <p>Edition ${edition} records ${countLabel(disclosures, "public disclosure")} (${disclosures - reported} confirmed, ${reported} reported) and ${countLabel(fallbacks, "listing")} dated by PDPC publication. Follow a date to its source. Dates can change when earlier evidence emerges.</p>
 ${extended ? `<p class="note">Reported means the evidence had not met SafeSG’s confirmation threshold by the edition cutoff. Some organisations confirmed an attack while the effect on individuals remained uncertain.</p><details><summary>View all ${listings} listings and their sources</summary>` : ""}
 ${items
   .filter((r) => r.in_timeline)
   .map(
     (r) =>
       `<div class="brief-entry"><a href="../incidents/${r.id}.html">${esc(r.organisation)} →</a><span>${extended ? esc(r.status) + " · " : ""}${r.listed_by} · ${dateLink(r.listed, r.disclosure_source || r.pdpc_source)}</span></div>`,
   )
   .join("")}
 ${extended ? `</details><h2>How ${items.length} records become ${listings} listings</h2>` : "<h2>Reproduce the count</h2>"}
 <p>Each incident appears once on the disclosure date saved in this edition or, if missing, its PDPC publication date. The quarter had ${countLabel(publications, "distinct PDPC publication")} covering ${countLabel(pdpc_ids, "incident")}. ${extended ? esc(copy.reconciliation) : `Of those incidents, ${overlap} also had a public disclosure this quarter.`}</p>
 <p class="note">The CSV includes both date groups. Filter the in_timeline column to true to reproduce the chart. Record links open the current register. The files below preserve the evidence as of edition ${edition}.</p>
 ${extended ? '<p class="note">The final day includes reports verified by the edition cutoff in Singapore time. Later editions may revise these counts.</p>' : ""}
 <p class="brief-files">${extended ? `<a download href="${quarter.toLowerCase()}.zip">Verification files ↓</a><a download href="${quarter.toLowerCase()}-newsroom.md">Newsroom notes ↓</a>` : ""}<a download href="${quarter.toLowerCase()}.csv">Evidence CSV ↓</a><a href="${editionBase}incidents.json">Edition JSON</a><a href="${editionBase}manifest.json">Checksums</a><a href="https://github.com/omniwave-ai/safesg/blob/main/scripts/check_brief.py">Check with Python ↗</a></p>
 ${(copy.previous ?? []).map((prior) => `<p class="note"><a href="${esc(prior.edition)}/${quarter.toLowerCase()}.csv" download>Earlier CSV · ${esc(prior.edition)} ↓</a> ${esc(prior.note)}</p>`).join("")}
 <p class="note">SafeSG · ${period} quarterly brief · Edition ${edition} · Singapore time · <a href="${url}">Permanent link</a></p>
 </article></main>${footer}</html>`;
}

// The collector only writes private drafts. Public reports are independently
// selected in data/briefs.json and always built from a verified frozen edition.
export function planDrafts(today, release, published) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) throw Error("Invalid review date");
  const result = [];
  const covered = new Set(published.map((r) => r.quarter));
  const from = published.map((r) => r.quarter).sort()[0] || "2026-Q3";
  for (let n = +from.slice(0, 4) * 4 + Number(from.at(-1)) - 1; ; n++) {
    const key = Math.floor(n / 4) + "-Q" + ((n % 4) + 1),
      { end } = quarterDates(key);
    if (end >= today) break;
    if (!covered.has(key))
      result.push({ quarter: key, ready: release.through >= end });
  }
  return result;
}
export function drafts(
  today = singaporeDay(),
  directory = ".local/quarterly",
  published,
  edition,
) {
  const json = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
  const release = edition ?? json("data/release.json");
  const plan = planDrafts(
    today,
    release,
    published ?? json("data/briefs.json"),
  );
  for (const entry of plan) {
    if (!entry.ready) continue;
    const report = snapshot(release.version, entry.quarter);
    const root = path.join(directory, entry.quarter);
    fs.mkdirSync(root, { recursive: true, mode: 0o700 });
    for (const [ext, body] of [
      ["csv", briefCSV(report)],
      ["json", JSON.stringify(report, null, 2) + "\n"],
    ]) {
      const file = root + "/" + report.edition + "." + ext;
      if (fs.existsSync(file) && fs.readFileSync(file, "utf8") === body)
        continue;
      fs.writeFileSync(file + ".tmp", body, { mode: 0o600 });
      fs.renameSync(file + ".tmp", file);
    }
  }
  return plan;
}
if (
  process.argv[1] &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url
)
  console.log(JSON.stringify(drafts()));

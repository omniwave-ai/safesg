import { unpack } from "./editions.mjs";
import { esc, shift, fourWeeks, format, tableCSV } from "../src/model.js";
import { origin } from "../src/pages.js";

export const noticeBriefPath = "reports/2026-12-19-notices";
export const noticeEdition = "2026-12-19.3";
export function noticeSample(version = noticeEdition) {
  const { files } = unpack("data/editions/" + version + ".json.gz");
  const { records, release } = JSON.parse(files["incidents.json"]);
  const reviews = new Map(
    JSON.parse(files["notices.json"]).map((n) => [n.id, n.review]),
  );
  const end = release.through;
  const start = shift(end, 1 - fourWeeks);
  const rows = records
    .filter(
      (r) =>
        r.disclosed &&
        r.disclosed.slice(0, 10) >= start &&
        r.disclosed.slice(0, 10) <= end,
    )
    .sort(
      (a, b) =>
        b.disclosed.localeCompare(a.disclosed) || a.id.localeCompare(b.id),
    )
    .map((r) => ({
      id: r.id,
      organisation: r.organisation,
      date: r.disclosed.slice(0, 10),
      review: reviews.get(r.id),
    }));
  const count = (field) => rows.filter((row) => row.review?.[field]).length;
  return {
    rows,
    start,
    end,
    version,
    action: count("action"),
    help: count("help"),
    reviewed: rows.filter((row) => row.review).length,
  };
}
export function buildNoticeBrief(write, footer, nav="") {
  const { version, rows, start, end, action, help, reviewed } = noticeSample();
  if (rows.length !== 19 || reviewed !== 19 || action !== 18 || help !== 12)
    throw Error("Check the saved notice review and copy");
  const archive = origin + "releases/" + version + "/";
  const url = origin + noticeBriefPath;
  const title = "12 of 19 SafeSG entries told readers where to get help";
  const description =
    "A four-week check of the guidance SafeSG published alongside 19 Singapore-linked data breach disclosures.";
  const evidence = (id) => archive + "incidents/" + id;
  const atlas = rows.find((r) => r.id === "SG-0006");
  const source = atlas.review.sources.find((url) =>
    url.includes("straitstimes.com/"),
  );
  if (!source || atlas.review.help) throw Error("Check Atlas source");
  write(
    noticeBriefPath + ".csv",
    tableCSV([
      [
        "edition",
        "id",
        "organisation",
        "disclosed_sgt",
        "action",
        "help",
        "record",
        "review_sources",
      ],
      ...rows.map((r) => [
        version,
        r.id,
        r.organisation,
        r.date,
        r.review.action,
        r.review.help,
        evidence(r.id),
        r.review.sources.join(" | "),
      ]),
    ]),
  );
  write(
    noticeBriefPath + ".html",
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${title} · SafeSG</title><meta name="description" content="${description}"><link rel="canonical" href="${url}">
  <link rel="alternate" type="application/rss+xml" title="SafeSG updates" href="/updates.xml">
  <script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "Article", name: title, description, url, isBasedOn: archive + "manifest.json" })}</script>
  <link rel="stylesheet" href="/style.css">${nav}<main class="wrap"><article class="resource-page">
  <a class="return" href="/research">← Research</a>
  <p class="k">Notice review · ${format(start, false)} to ${format(end)}</p>
  <h1>${title}</h1>
  <p>From ${format(start, false)} to ${format(end)}, SafeSG recorded ${rows.length} public disclosures. We suggested a step readers could take in ${action} entries. In ${help}, we also told readers where to ask for help.</p>
  <p>These counts describe what readers could find in <a href="${archive}manifest.json">SafeSG edition ${version}</a>. They include our own suggestions. A blank entry tells us nothing about what a company may have told customers privately.</p>
  <h2>What we missed</h2>
  <p>We checked the seven entries that gave no direction on where to ask for help. One was <a href="${evidence(atlas.id)}">Atlas Kitchen</a>. Its spokesperson gave diners a way to reach the data protection officer in <a href="${esc(source)}">The Straits Times</a>. We added that information to the <a href="/incidents/SG-0006">current record</a>.</p>
  <h2>Check the evidence</h2>
  <p>Open a saved record to check the original reports. A suggestion to contact a company can count as help even when it gives no email address or phone number.</p>
  <div class="resource-links"><a href="/${noticeBriefPath}.csv" download>Download all ${rows.length} rows ↓</a><a href="${archive}notices.json">Saved reviews</a><a href="${archive}incidents.json">Saved records</a></div>
  <dl class="metric-lines">${rows.map((r) => `<div><dt><a href="${evidence(r.id)}">${esc(r.organisation)}</a></dt><dd>${esc(r.review.help || "No help route recorded")}</dd></div>`).join("")}</dl>
  <h2>How to repeat the count</h2>
  <p>Match the two JSON files by incident ID. Include each ID once if its first public disclosure fell within these 28 Singapore calendar days. Exclude entries dated only by PDPC publication. Separate customer notices may involve the same supplier.</p>
  <p>Count non-empty <code>review.action</code> and <code>review.help</code> fields separately. All ${reviewed} entries had a review. The general precautions shown on every page are excluded.</p>
  <p>This internal check used AI to compare public sources. Independent review is open. <a href="/contribute">Share a public source</a> or <a href="/research">check another finding</a>.</p>
  <p class="note">SafeSG contributors · Edition ${version} · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> for original work. Third-party sources retain their own terms.</p>
  </article></main>${footer}</html>`,
  );
}

import { analysis } from "./analysis.js";
import { esc, format } from "./model.js";

import data from "../data/indicators.json" with { type: "json" };
const fmt = (n) => n.toLocaleString("en-SG");
export function localFinding(records, release, staticPage = false) {
  const end = new Date(release.through.slice(0, 7) + "-01T00:00:00Z");
  const month = (offset) =>
    new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - offset, 1));
  const label = (offset) =>
    month(offset).toLocaleDateString("en-GB", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });
  const cases = (offset) =>
    records.filter((r) =>
      r.disclosed?.startsWith(month(offset).toISOString().slice(0, 7)),
    );
  const rows = cases(1),
    previous = cases(2).length;
  if (!rows.length)
    return `<p>No first public reports recorded for ${label(1)}. Some incidents become public later.</p>`;
  const items = (field) => rows.filter((r) => r.information.includes(field));
  const fields = [...new Set(rows.flatMap((r) => r.information))]
    .map((f) => [f, items(f)])
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  const identity = items("Identity documents");
  const unknown = identity.filter((r) => r.status === "Reported").length;
  const known = rows.filter((r) => r.occurred).length;
  const cards = identity.length ? identity : rows;
  const statement = identity.length
    ? `${identity.length} of ${rows.length} disclosures mentioned identity documents`
    : `${rows.length} incidents became public`;
  return `<section class="sg-finding">
  <div><div class="sg-kicker">Singapore · ${label(1)} · All sectors</div>
  <h2>${statement}</h2>
  <p>SafeSG recorded ${rows.length} first public reports in ${label(1).split(" ")[0]} and ${previous} in ${label(2).split(" ")[0]}. ${known === 1 ? `Only one of the ${rows.length} has a known start date.` : `We know when ${known} of those ${rows.length} incidents began.`}</p>
  ${unknown ? `<p>Exposure remains unconfirmed in ${unknown} of the ${identity.length} cases that mention identity documents.</p>` : ""}
  <details><summary>View ${cards.length} incident records</summary>
  <ul>${cards.map((r) => `<li><a href="${staticPage ? "/incidents/" : "#"}${r.id}${staticPage ? "" : "?from=patterns&mode=news"}">${esc(r.organisation)}</a> · ${r.status === "Reported" ? "Unconfirmed" : "Confirmed incident"}</li>`).join("")}</ul></details></div>
  <figure><figcaption>Information mentioned in the ${rows.length} reports</figcaption>
  ${fields
    .slice(0, 5)
    .map(
      ([field, group]) =>
        `<div class="sg-rank"><span>${esc(field)}</span><span><i style="width:${(group.length * 100) / rows.length}%"></i></span><b>${group.length}</b></div>`,
    )
    .join("")}
  <small>Top five categories. A report can mention several. Source · <a href="https://breaches.01-digital.com/releases/${release.version}/incidents.csv">SafeSG ${release.version}</a></small></figure>
  </section>`;
}
export function widerContext(offline = false) {
  const [a, b] = data.csa.years.slice(-2);
  const change = (x, y) => (x > y ? "fell" : x < y ? "rose" : "held steady");
  const samples = Object.entries(data.apwg.at(-1).months);
  const latest = samples.at(-1);
  return `<section class="sg-context"><div><div class="sg-kicker">Singapore · Annual figures</div>
 <h2>What did people report to CSA?</h2>
 <p>In ${b.year}, reports of phishing attempts ${change(a.phishing, b.phishing)} and ransomware reports ${change(a.ransomware, b.ransomware)}.</p>
 <table><thead><tr><th>Reports</th><th>${a.year}</th><th>${b.year}</th></tr></thead><tbody><tr><th>Phishing attempts, approx.</th><td>${fmt(a.phishing)}</td><td>${fmt(b.phishing)}</td></tr><tr><th>Ransomware cases</th><td>${a.ransomware}</td><td>${b.ransomware}</td></tr></tbody></table>
 <small>Source · <a href="${data.csa.source}">Cyber Security Agency of Singapore</a></small></div>
 <div><div class="sg-kicker">Global perspective</div>
 <h2>How common are phishing sites?</h2>
 <p><a href="${data.apwg.at(-1).source}#page=3">APWG</a> recorded ${fmt(latest[1])} distinct phishing sites worldwide in ${format(latest[0] + "-01").slice(2)}. A single site can appear in thousands of messages, so this figure can’t be compared directly with Singapore’s reported attempts.</p>
 <a href="${offline ? "global-indicators.html" : "/global-indicators"}">Explore Global Indicators →</a></div></section>
 <aside class="sg-help"><strong>Received a breach notice?</strong> <a href="${offline ? "#guide" : "/guide"}">See what to do based on the information involved →</a></aside>`;
}
const num = (n) => n.toLocaleString("en-SG");
export function columns(points, unit = "") {
  const peak = Math.max(1, ...points.map(([, n]) => n));
  return `<div class="time-columns">${points
    .map(
      ([label, n]) =>
        `<div><span>${label}</span><i style="height:${(100 * n) / peak}%"><b>${num(n)}${unit}</b></i></div>`,
    )
    .join("")}</div>`;
}

export function readingLinks(offline = false) {
  const story = analysis[0];
  const href = (path) => (offline ? path + ".html" : "/" + path);
  return `<div class="sg-onward"><a href="${offline ? "#impact" : "/impact"}">Compare potential harm →</a><a href="${offline ? "#data" : "/data"}">Explore the underlying records →</a></div>
  <nav class="pattern-reading" aria-label="Further reading">
  <div><h2><a href="${href("analysis")}">SafeSG Analysis</a></h2>
  <p>Latest · ${format(story.date)}</p><a href="${href("analysis/" + story.slug)}">${esc(story.title)} →</a></div>
  <div><h2><a href="${href("quarterly")}">SafeSG Quarterly</a></h2><p>One investigation every three months.</p>
  <a href="${href("quarterly")}">Preview the newsletter and subscribe →</a></div>
  </nav>`;
}

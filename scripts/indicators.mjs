import data from "../data/indicators.json" with { type: "json" };
import { format, tableCSV } from "../src/model.js";
const num = (n) => n.toLocaleString("en-SG");
const month = (k) => (k.length === 4 ? k : format(k + "-01").slice(2));
const reports = data.dbir;
const vc = data.vcdb;
const phishing = Object.assign({}, ...data.apwg.map((q) => q.months));
const series = [
  [
    "cve",
    "Software flaws made public",
    "CVE records published",
    data.cve.values,
    "A record enters this count when the CVE Program publishes it. More organisations reporting flaws can also push the count up. Rejected records are excluded.",
    `<a href="${data.cve.source}">CVE Program via Our World in Data</a> · UTC publication month`,
  ],
  [
    "kev",
    "Flaws used in attacks",
    "Additions to CISA’s catalogue",
    data.kev.values,
    "CISA adds a flaw when it has evidence that someone has exploited it. A flaw added this month may have been published years earlier. Dividing these additions by this month’s CVEs would give a misleading rate.",
    `<a href="${data.kev.source}">CISA via Our World in Data</a> · Month added`,
  ],
  [
    "phishing",
    "Phishing sites reported",
    "Unique sites reported to APWG",
    phishing,
    "A single site can appear in many emails. APWG counts distinct phishing sites reported to its network within each month. A change in reporting can change the total.",
    "APWG · " +
      data.apwg
        .map((q) => {
          const first = Object.keys(q.months)[0];
          return `<a href="${q.source}#page=3">Q${Math.ceil(+first.slice(5) / 3)} ${first.slice(0, 4)}</a>`;
        })
        .join(" · "),
  ],
  [
    "partners",
    "When a third party is involved",
    "Share of breaches in Verizon’s study",
    Object.fromEntries(reports.map((r) => [r.year, r.thirdParty])),
    "Third parties can include suppliers that hold customer data or provide software. Verizon’s contributors and samples change between reports. The percentages describe the cases in each study.",
    "Verizon Data Breach Investigations Reports · 2024 share estimated in the 2025 report",
  ],
];
function plot(rows, unit) {
  const peak = Math.max(...rows.map((r) => r[1]));
  const top =
    [
      10, 20, 30, 50, 75, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 30000,
      50000, 100000, 200000, 500000, 1000000,
    ].find((n) => n >= peak) || peak;
  const tick = (n) => (n >= 1000 ? n / 1000 + "k" : n + unit);
  const step = rows.length > 24 ? 12 : rows.length > 3 ? 3 : 1;
  return `<div class="gi-plot" role="img" aria-label="${rows.map(([k, n]) => month(k) + " " + num(n) + unit).join(", ")}">
 <div class="gi-scale"><span>${tick(top)}</span><span>${tick(top / 2)}</span><span>0</span></div>
 <div class="gi-graph">${rows
   .map(([k, n], i) => {
     const label = rows.length > 24 ? k.slice(0, 4) : month(k);
     const show =
       rows.length > 24
         ? i === 0 || k.endsWith("-01")
         : rows.length <= 3 ||
           i === 0 ||
           i === rows.length - 1 ||
           (i % step === 0 && rows.length - 1 - i >= 3);
     const minor =
       rows.length > 60
         ? i % 24 !== 0
         : rows.length <= 24 &&
           rows.length > 3 &&
           i !== 0 &&
           i !== rows.length - 1 &&
           (i % 6 !== 0 || rows.length - i <= 3);
     return `<div title="${month(k)} · ${num(n)}${unit}"><i style="height:${(100 * n) / top}%">${rows.length < 4 ? `<b>${unit && k === "2024" ? "≈" : ""}${num(n)}${unit}</b>` : ""}</i>${show ? `<span class="${minor ? "gi-minor" : ""}">${label}</span>` : ""}</div>`;
   })
   .join("")}</div></div>`;
}
function figure([id, title, metric, values, copy, credit]) {
  const all = Object.entries(values),
    rows = all.filter(([k]) => k >= "2020"),
    [last, n] = rows.at(-1),
    unit = id === "partners" ? "%" : "";
  const sample = unit
    ? `<table><thead><tr><th>Report</th><th>Breaches</th><th>Countries</th><th>Share</th></tr></thead><tbody>${reports.map((r) => `<tr><td><a href="${r.source}">${r.year}</a></td><td>${num(r.breaches)}</td><td>${r.countries}</td><td>${r.year === 2024 ? "≈" : ""}${r.thirdParty}%</td></tr>`).join("")}</tbody></table><small>Each study covers the 12 months ending in October of the year before publication.</small>`
    : `<details><summary>Monthly values</summary><div class="gi-scroll"><table><thead><tr><th>Month</th><th>${metric}</th></tr></thead><tbody>${all.map(([k, v]) => `<tr><td>${month(k)}</td><td>${num(v)}</td></tr>`).join("")}</tbody></table></div></details>`;
  return `<section id="${id}" class="gi-series"><div><h2>${title}</h2><strong>${num(n)}${unit}</strong><div class="gi-when">${unit ? "Study published in " : ""}${month(last)}</div><p>${copy}</p></div>
 <figure><figcaption>${metric} · ${month(rows[0][0])} – ${month(last)}</figcaption>
 ${plot(rows, unit)}<small>Source · ${credit}</small>${sample}</figure></section>`;
}
export function buildIndicators(write, metadata, nav, footer, icon) {
  const csv = [["series", "period", "value", "unit", "source"]];
  for (const [id, , metric, values] of series)
    for (const [k, n] of Object.entries(values)) {
      const source =
        id === "partners"
          ? reports.find((r) => r.year === Math.max(2025, +k)).source
          : id === "phishing"
            ? data.apwg.find((q) => Object.hasOwn(q.months, k)).source
            : data[id].source;
      csv.push([
        metric,
        k,
        n,
        id === "partners"
          ? k === "2024"
            ? "approximate percent"
            : "percent"
          : "count",
        source,
      ]);
    }
  write("global-indicators.csv", tableCSV(csv));
  write(
    "global-indicators.html",
    `<!doctype html><html lang="en-SG"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${metadata("global-indicators")}${icon}<link rel="stylesheet" href="style.css"></head>
 <body data-view="global-indicators">${nav}<main class="wrap gi">
 <h1>Global Indicators</h1><p class="sg-deck">Track newly published software flaws, evidence of exploitation, phishing sites and the role of suppliers in data breaches.</p>
 <div class="gi-meta"><span>Sources checked ${format(data.checked)}</span><a href="global-indicators.csv" download>Download all four series (CSV) ↓</a></div>
 <nav class="gi-nav" aria-label="Indicators"><a href="#cve">Published flaws</a><a href="#kev">Exploited flaws</a><a href="#phishing">Phishing</a><a href="#partners">Third parties</a></nav>
 ${series.map(figure).join("")}
 <aside class="gi-note"><h2>Can we compare countries?</h2>
 <p>We found ${num(vc.distinct)} distinct incident IDs in ${num(vc.rows)} rows in the VERIS Community Database. Of those IDs, ${num(vc.us)} mention US victims and ${vc.sg} mention Singapore. A case can involve several countries. That uneven coverage makes the database useful for finding examples and unreliable for ranking countries.</p>
 <small>SafeSG counts from the <a href="${vc.source}">VERIS Community Database, ${format(vc.date)}</a> · <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a></small></aside>
 <p><a href="patterns.html">Explore Singapore’s breach patterns →</a></p>
 </main>${footer}</body></html>`,
  );
}

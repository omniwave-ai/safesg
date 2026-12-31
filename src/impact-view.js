import { currentService } from "./service-findings.js";
import disruptions from "./disruption.json" with { type: "json" };
import {editorial} from "./newsroom.js";
import {
  harmCoverage,
  harmGroups,
  gapFor,
  scoreLabel,
  timelineScore,
  levelKey,
} from "./harm-label.js";
import { origin, personalHarmPath } from "./pages.js";
import { brand, marketFigures } from "./reading.js";
import {
  groupLabels,
  scopeLabel,
  localFigures,
  overviewGroups,
  overviewScope,
  populationText,
} from "./geography.js";
import { esc, format, impact, dayOf } from "./model.js";
import { bands, categories, exposures } from "./impact.js";
import { level, selectedImpact, selectedHarm } from "./selection.js";

const number = (n) => n.toLocaleString("en-SG");
const date = (r, mode) => dayOf(r, mode) || r.regulatory.published;
const stamp = (r, mode) =>
  `<time datetime="${date(r, mode)}">${format(date(r, mode))} <small>${mode === "pdpc" || !r.disclosed ? "PDPC" : "Disclosure"}</small></time>`;
const coverage = [
  ["Data types", (r) => !!r.information.length],
  ["Exposure or disruption", (r) => r.profile.exposure !== "Unknown"],
  ["Any reported amount", (r) => r.geography.scope !== "Undisclosed"],
  ["Population estimate", (r) => !!r.profile.scale.people],
  ["At least one harm score", (r) => harmCoverage(r) !== "none"],
  [
    "Geography of headline count",
    (r) => !!r.impact && r.impact.scope !== "Unknown",
  ],
  ["Reported consequences", (r) => !!r.profile.facts.consequences?.length],
];
export function viewRows(records, mode, sector) {
  return records
    .filter(
      (r) =>
        (!sector || r.sector === sector) && (mode === "all" || dayOf(r, mode)),
    )
    .sort(
      (a, b) =>
        date(b, mode).localeCompare(date(a, mode)) || a.id.localeCompare(b.id),
    );
}
// Keep an exposure and its rating together. Headcounts measure a different
// thing, and an unassessed exposure must never inherit a neighbour's level.
// Paragraph 9 of the Love, Bonito decision explicitly separates these
// groups. Never infer a partition from a matching sum or include geography.
function customerBreakdown(r) {
  if (r.id !== "SG-3225" || r.impact?.unit !== "customers" ||
      r.impact.qualifier !== "exact" || !r.impact.value ||
      !r.profile.facts.scope_note?.label.includes("mutually exclusive")) return null;
  const groups = ["Order data only", "Both order and card data", "Card data only"]
    .map(label => r.figures?.find(f => f.label === label));
  if (!groups.every(f => f && f.unit === r.impact.unit &&
      f.qualifier === "exact" && f.source === r.citations.impact &&
      Number.isSafeInteger(f.value) && f.value > 0) ||
      groups.reduce((sum, f) => sum + f.value, 0) !== r.impact.value) return null;
  return groups;
}

export function incidentLead(r, fallback) {
  return customerBreakdown(r)
    ? "A fake checkout form diverted card details to the attacker. The PDPC found that the attacker also took order records separately."
    : fallback;
}

function combinedRatings(r, groups) {
  if (!customerBreakdown(r) || groups.length !== 3) return null;
  const ordered = [
    ["Customers whose order information alone was taken", "Customers whose order details alone were stolen"],
    ["Customers whose card and order data were both taken", "Customers whose order and payment card details were stolen"],
    ["Customers whose card information alone was taken", "Customers whose payment card details alone were stolen"],
  ].map(labels => groups.find(g => labels.includes(g.group)));
  return ordered.every(g => g?.band && !g.reason && g.urls.length === 1 &&
    g.urls[0] === r.citations.impact) ? ordered : null;
}

function customerChart(r, ratings, mark) {
  const groups = customerBreakdown(r);
  if (!groups) return "";
  let x = 0;
  const segments = groups.map(({ value }) => {
    const rect = `<rect x="${x}" width="${value}" height="1"/>`;
    x += value;
    return rect;
  });
  const labels = ["Order details only", "Orders and cards", "Card details only"];
  return `<figure class="customer-chart">
    <figcaption>Data taken by customer group</figcaption>
    <svg viewBox="0 0 ${x} 1" preserveAspectRatio="none" aria-hidden="true">${segments.join("")}</svg>
    <ul>${groups.map((f, i) => `<li><span>${labels[i]}</span><b>${number(f.value)}</b>${ratings ? mark(ratings[i].band) : ""}</li>`).join("")}</ul>
  </figure>`;
}

function readerHarm(r,reader,groups,mark,cite,chart,sameLevel,common,service) {
 const rated=groups.filter(x=>x.band).length;
 const heading=!rated?(service?"Why personal harm is unrated":"Why there’s no rating"):rated<groups.length?"Potential harm by group":"Potential harm";
 const rows=groups.map(g=>{
   const item=reader.groups[g.group];
   const finding = item.finding || ({exposure:"Access unconfirmed", details:"Details unclear", scope:"Scope unclear", disruption:"Disclosure unconfirmed"})[gapFor(r,g.group)];
   return `<div class="reader-group">
   <div class="group-title"><b>${esc(item.label)}</b>${sameLevel?"":g.band?mark(g.band):`<span class="unrated">${esc(finding || "Unrated")}</span>`}</div>
   <p>${esc(g.band?item.why:item.missing)}${g.urls.map(url=>cite(url,"Exposure")).join("")}</p>
   ${g.band && item.limit ? `<p class="rating-limit"><b>What remains unclear</b>${esc(item.limit)}</p>` : ""}
   </div>`;
 }).join("");
 return `<div class="reader-harm"><div class="harm-heading"><h2>${heading}</h2>${sameLevel?mark(common):""}</div>
 ${sameLevel&&groups.length>1?`<p class="harm-scope">${groups.length===3&&chart?"All three customer groups":"All groups"} share this rating.</p>`:""}
 ${rated&&rated<groups.length?`<p class="harm-scope">${rated} of ${groups.length} groups rated</p>`:""}
 ${rows}
 <a class="harm-method" href="${origin+personalHarmPath}">How SafeSG assesses harm →</a>
 </div>${chart}`;
}

function disruptionDetail(r, reader, cite) {
  const d = disruptions[r.id];
  if (!currentService(r, reader, d)) return "";
  const tone = d.recoveryStatus === "Fully restored" ? "complete" :
    d.recoveryStatus === "Recovery unconfirmed" ? "unknown" : "loss";
  return `<section class="disruption-card">
    <h2>Service disruption${cite(d.source, "Service disruption")}${d.support ? cite(d.support,"Operational impact") : ""}</h2>
    <b class="service-outcome" data-tone="${d.outcome === "Extent unclear" ? "unknown" : "impact"}">${esc(d.outcome)}</b>
    <p>${esc(d.effect)}</p>
    <h2 class="recovery-heading">Recovery${cite(d.recoverySource, "Recovery")}</h2>
    <b class="service-outcome" data-tone="${tone}">${esc(d.recoveryStatus)}</b>
    ${d.recoveryScope ? `<span class="recovery-scope">${esc(d.recoveryScope)}</span>` : ""}
    <p>${esc(d.recovery)}</p>
  </section>`;
}

export function profileDetail(r, cite) {
  const groups = harmGroups(r);
  const g = r.geography;
  const { scale, facts, possible } = r.profile;
  const markets = marketFigures(r);
  const hasLevel = groups.some((x) => x.band);
  const uncertain =
    r.status === "Reported" ||
    ["Possible exposure", "Unknown"].includes(r.profile.exposure) ||
    scale.basis === "Extent unconfirmed" ||
    scale.basis === "Possible number or upper bound" ||
    r.impact?.qualifier?.startsWith("possibly");
  const common = timelineScore(r);
  const mark = (level) =>
    `<strong class="harm-level" data-level="${levelKey(level)}">${esc(level)}</strong>`;
  const headline =
    r.impact?.qualifier === "possibly about" && r.impact.unit === "people"
      ? "About " + number(r.impact.value) + " people may be affected"
      : r.impact
        ? impact(r)
        : "";
  const amounts = markets.length
    ? markets
    : headline
      ? [{ text: headline, source: r.citations.impact }]
      : [];
  const resets = r.figures?.find(
    (f) =>
      f.unit === "passwords" &&
      f.label === "Passwords reset in the affected group" &&
      f.qualifier === "exact",
  );
  const scope =
    r.impact && !markets.length
      ? r.impact.scope === "Unknown"
        ? "No country breakdown"
        : scopeLabel(r.impact.scope)
      : markets.length === 1
        ? "Singapore figure unknown"
        : "";
  const sharedReason=groups.length>1 && groups[0].reason && groups.every(g=>g.reason===groups[0].reason) ? groups[0].reason : "";
  const commonSource = groups.length && groups.every(a=>a.urls[0]===groups[0].urls[0]) ? groups[0].urls[0] : null;
  const rows = groups.map((a) => {
    const evidence = (!commonSource || !hasLevel) && a.urls[0] ? cite(a.urls[0], "Exposure") : "";
    return `<li>${a.band ? mark(a.band) : ""}<span>${esc(a.group)}${evidence}${!editorial(r).why && !sharedReason && a.reason && (groups.length > 1 || r.status !== "Reported") ? `<small>${esc(a.reason)}</small>` : ""}</span></li>`;
  });
  const sameLevel = common && new Set(groups.map((x) => x.band)).size === 1;
  const harm =
    sameLevel && groups.length > 1
      ? `<div class="single-level">${mark(common)}<span>${groups.map((x) => esc(x.group)+(commonSource||!x.urls[0]?"":cite(x.urls[0],"Exposure"))).join(" · ")}</span></div>`
      : groups.length
        ? `<ul class="exposure-list">${rows.join("")}</ul>`
        : "";
  const sharedAmount = amounts.length>1 && amounts.every(x=>x.source===amounts[0].source) && amounts[0].source;
  const primary = amounts
    .map(
      ({ text, source }) =>
        `<div><strong>${esc(text)}</strong>${source && !sharedAmount ? cite(source, "Reported figure") : ""}</div>`,
    )
    .join("");
  const subset =
    facts.people && scale.people && scale.people !== r.impact?.value
      ? `<p>${esc(facts.people.label)} · ${esc(populationText(r))}${cite(scale.source, "Population")}</p>`
      : "";
  const ratings = combinedRatings(r, groups);
  const sharedRating = ratings && sameLevel;
  const reader = editorial(r).reader;
  const chart = customerChart(r, sharedRating ? null : ratings, mark);
  return `<section id="affected" class="ip-card">
  ${primary || subset || !hasLevel ? `<h2>${uncertain ? "Who may be affected" : "Who was affected"}${sharedAmount ? cite(sharedAmount,"Reported figures") : ""}</h2>` : ""}
  ${primary ? `<div class="market-summary">${primary}${scope ? `<div class="scope-label">${esc(scope)}</div>` : ""}</div>` : ""}
  ${subset}
  ${resets ? `<p>Account holders whose passwords were reset · ${number(resets.value)} users${cite(resets.source, "Password resets")}</p>` : ""}
  ${reader && groups.length && groups.every(g=>reader.groups[g.group]) ? readerHarm(r,reader,groups,mark,cite,chart,sameLevel,common,disruptions[r.id]) : `${!ratings ? chart : ""}
  ${hasLevel ? `<div class="ip-title"><h2>Potential harm${commonSource ? cite(commonSource,"Exposure") : ""}</h2><a href="${origin + personalHarmPath}">How we rate harm →</a></div>` : ""}
  ${editorial(r).why ? `<p class="rating-note">${esc(editorial(r).why)}</p>` : ""}
  ${sharedRating ? `<div class="single-level">${mark(common)}<span>All three customer groups</span></div>${chart}` : ratings && chart ? chart : harm}
  ${sharedReason ? `<p class="note">${esc(sharedReason)}</p>` : ""}
  ${!harm && !primary && !subset ? `<p>${esc(r.information.join(" · ") || r.category)}</p>` : ""}
  ${!editorial(r).why && possible && possible!=="Loss of personal privacy" && hasLevel ? `<p class="possible">What to watch for · ${esc(possible)}.</p>` : ""}`}
  ${disruptionDetail(r, reader, cite)}
  ${(facts.consequences || []).map((n) => `<p>${esc(n.label)}${cite(n.source, "Documented effect")}</p>`).join("")}
</section>`;
}

export function assessmentDetail(r, cite) {
  const groups = harmGroups(r);
  const g = r.geography;
  const p = r.profile;
  const f = p.facts;
  const shared=groups.length>1 && groups.every(a=>JSON.stringify(a.urls)===JSON.stringify(groups[0].urls));
  return `<h3>Personal harm assessment${shared?groups[0].urls.map(u=>cite(u,"Harm score")).join(""):""}</h3>
  ${groups.some(a=>a.band) ? "<p>SafeSG’s provisional score estimates potential harm to one person. It does not measure the likelihood of fraud or the organisation’s security.</p>" : ""}
  ${groups.length ? groups.map((a) => `<p class="assessed-group"><b>${esc(a.group)}</b> · ${esc(scoreLabel(a.score))}${a.reason ? " · " + esc(a.reason) : ""}${shared?"":a.urls.map((u) => cite(u, "Harm score")).join("")}</p>`).join("") : "<p>No current assessment for this version of the record.</p>"}
  <p><a href="${origin + personalHarmPath}">How SafeSG assesses personal harm</a> · <a href="#method">Methodology</a></p>
  <h3>Exposure and scope</h3>
  <p>${esc(p.exposure)} · ${esc(p.confidence)}${cite(p.source, "Exposure")}</p>
  ${g.population_group ? `<p>${esc(g.population_group)}${p.scale.source ? cite(p.scale.source, "Population") : ""}</p>` : ""}
  ${g.basis && !g.basis.startsWith("No affected population figure was established") ? `<p>${esc(g.basis)}${cite(g.source, "Geographic evidence")}</p>` : ""}
  ${g.comparisons.length ? `<div class="geo-evidence"><h3>Source notes</h3>${g.comparisons.map((c) => `<p><b>${esc(c.relation)}</b> · ${esc(c.note)}${cite(c.source, "Comparison")}</p>`).join("")}</div>` : ""}
  ${f.scope_note ? `<p class="scope-note">${esc(f.scope_note.label)}${cite(f.scope_note.source, "Scope")}</p>` : ""}
  ${(f.suppliers || []).map((n) => `<p>${esc(n.provider)} → ${esc(n.service)}${cite(n.source, "Provider link")}</p>`).join("")}`;
}

export const methodology = `<h1>Methodology</h1>
<h2>What counts as an incident?</h2>
<p>We include documented loss of access, alteration, loss or exposure of personal data and credible reports of possible exposure involving people in Singapore, a Singapore organisation or a local service. General warnings, unsupported claims and outages alone are excluded.</p>
<details class="explain"><summary>Evidence labels and examples</summary>
<p><b>Confirmed</b> means the organisation or an authority acknowledged an effect on personal data, directly or through reporting. Losing access to records can qualify even when nobody stole them.</p>
<p><b>Reported</b> means credible evidence links an incident to personal information, but the effect on those records or their origin remains uncertain. For example, an intruder may have reached a database while investigators are still checking whether customer records were accessed. A service outage, an unsupported claim or a precautionary warning alone is insufficient.</p>
<p>We assess what happened to personal data separately from whether an organisation broke the law. For example, the PDPC found that <a href="#SG-0076">Sembcorp Marine</a> had taken reasonable precautions even though an intruder took personal data. A lawful disclosure alone does not qualify.</p>
<p><a href="#SG-0021">MoneySmart</a> reported an incident affecting Singapore and Hong Kong. A regional total cannot tell us how many people in Singapore were affected.</p>
<p>For <a href="#SG-3225">Love, Bonito in 2019</a>, 4,474 people in Singapore were part of the 5,561 customers overall. A <a href="#SG-0026">separate disclosure in July 2026</a> gave no total. <a href="#register?days=0&amp;q=lovebonito">Compare the two incidents →</a></p></details>
<h2>How do we check evidence?</h2>
<p>We look for public notices, company filings, official findings and original reporting. Two articles quoting one statement can support the same claim without independently confirming it.</p>
<p>Automated tools and AI flag new reports and changes. We check the evidence before publication. <a href="#sources">See source coverage</a>.</p>
<h2>How do we reconstruct an incident?</h2>
<p>We look for the first warning, how the incident happened, who it affected and what the organisation did next. We look beyond the first report for court outcomes, parliamentary replies and notices from suppliers or insurers. When accounts differ, we check whether they describe the same people, period and event. Source numbers lead to the supporting document and the relevant passage or section.</p>
<p>We distinguish what investigators established from what an organisation suspects. A weakness can contribute to a breach without proving how someone got in. A proposed fix may still be pending. When a source leaves a question open, we explain the uncertainty or leave that detail out.</p>
<p>We review new evidence as it arrives. The incident accounts on the data page supplement the current register. Earlier editions retain the information available when they were saved.</p>
<h2>Which date do we use?</h2>
<p>The timeline lists each incident by its earliest known public disclosure involving Singapore. When that date is missing, it uses the PDPC publication date. An earlier source can move a listing to another year.</p>
<p>Patterns counts incidents by one date at a time. Disclosures show when news became public, incident dates show when events began, and PDPC dates show when the regulator published an outcome. Records without the selected date are excluded. Changes in reporting and coverage can affect trends.</p>
<p>For example, <a href="#SG-0032">COURTS</a> reported a 2022 incident in 2026. The company reported no evidence that the data was taken.</p>
<details class="explain"><summary>Dates and counting rules</summary><p>Ranges end on the last Singapore calendar day covered by this edition. We show times only when verified. Four weeks covers 28 days. One decision can cover several incidents. When a disclosure date is missing, combined lists use the PDPC publication date.</p></details>
<h2>How do corrections work?</h2>
<p><a href="#contribute">Suggest a correction</a> with a public source and the incident ID. GitHub submissions are public. Leave out personal information and private correspondence. Changes are described on the record, and <a href="#releases">previous editions</a> remain available for comparison.</p>
<h2>Who was affected?</h2><p>A Singapore group is explicitly identified by location or a stated local characteristic such as citizenship. A Singapore service may include visitors and overseas users. Check each source for the definition. An organisation’s address, a server location or a Singapore regulator alone cannot locate a population.</p><p>Regional figures span several markets in one region. Global requires evidence of worldwide coverage. Multiple markets applies when the full extent is unclear. Geography unclear means there is a figure but no verified boundary. No figure found means we have no usable amount from the evidence reviewed. Neither gap means zero.</p>
<details class="explain"><summary>How the geographic groups work</summary><p>In the People view, each incident appears once under the group used for the population estimate. Across markets includes regional, global and other multi-market counts. No headcount includes reports that give only other measures and those without a usable figure. Show the full breakdown to separate them. The list rounds larger numbers for readability. Open an incident for the figure as reported and any narrower local groups.</p>
<p>The Reported figures view uses the headline measure, then a stated subgroup or the remaining figures. A count of records, an upper bound or a possible exposure can have known geography without an established population count. Select an incident for separate figures and sources. Never add a subset to a total.</p></details>
<h2>People affected</h2>
<p>In the combined view, we sort by disclosure date and use the regulatory publication date when disclosure is unknown. We use exact or approximate population counts, including explicitly described groups such as patients or employees. We leave accounts, users, profiles, sessions, letters, customer records and bookings in their original units. A count can refer to a loss of access alone. The headcount can include several groups whose details and risks differ. If the headline measures something else, we use a specific group supported by evidence and identify it in the record. A confirmed sample cannot establish the total exposed.</p>
<table><thead><tr><th>Scale</th><th>People</th></tr></thead><tbody>${bands.map(([k, , range]) => `<tr><td>${k}</td><td>${range}</td></tr>`).join("")}</tbody></table>
<p>Possible totals, upper bounds and figures for people at risk stay unclassified. When sources identify multiple groups, we may use one explicitly documented group for the chart. Its label and the other reported figures remain visible on the incident page. A lower bound can establish the top band if it already reaches one million. Estimates retain their qualifier. Counts may include other countries. A Singapore service does not establish residency. We never add overlapping groups or sum people across incidents.</p>
<h2>How do we score potential harm?</h2>
<p>We assess what the exposed details reveal, how easily someone could identify a person, who could access the information and how hard it would be to limit the consequences. When different people had different details exposed, we assess them separately. We describe potential harm as Limited, Moderate, High or Very high. When the evidence covers only some people, the incident page explains who the rating applies to. The number of people affected does not change the score.</p>
<p>If we can’t establish what was exposed, who it identifies or how it reached others, we leave the rating blank. Losing access to files can have serious consequences even when there’s no evidence that anyone else saw them.</p>
<aside class="harm-pilot"><strong>SafeSG harm score</strong><p>See how the four factors apply to Singapore’s HIV Registry disclosure.</p><a href="${origin + personalHarmPath}">How to read the 1–100 score →</a></aside>
<h2>How we use VERIS</h2><p>The <a href="https://github.com/vz-risk/veris">VERIS schema</a> guides our questions about the actor, action, asset and effect. SafeSG uses independent categories. These records are not validated VERIS exports. VERIS and Verizon do not endorse this project.</p>
<details class="explain"><summary>How to read the categories</summary><p><b>Possession</b> indicates possible exposure. It cannot establish that anyone read the data. <b>Confidentiality</b> means actual access or disclosure. <b>Availability</b> covers lost access. <b>Integrity</b> covers unauthorised changes. An unknown value means the review could not establish that fact.</p></details>
<h2>What the evidence supports</h2><p><a href="https://verisframework.org/attributes.html">VERIS</a> informs how we distinguish access or disclosure, loss of control, alteration and loss of use. Publicly disclosed means personal data appeared in public. A public listing for sale does not establish that a sale took place. We show one principal exposure in the chart. The record retains all assessed effects.</p>
<p>Direct source and attributed report describe the source used for exposure. Possible and undetermined flag uncertainty about the exposure itself. A source may support one claim while leaving other questions open. Coverage shows what has been coded so far. A missing supplier link or consequence means we have no coded finding.</p>
<h2>Singapore context</h2><p>Singapore’s <a href="https://sso.agc.gov.sg/Act/PDPA2012?ProvIds=pr26B-">PDPA section 26B</a> treats significant harm and significant scale as separate tests. The <a href="https://sso.agc.gov.sg/SL/PDPA2012-S64-2021?DocDate=20241014">notification regulations</a> prescribe 500 affected individuals for significant scale. A SafeSG score cannot determine whether an organisation met its legal obligations.</p>
<p><a href="#impact">Explore the records →</a> · <a href="#research">Test our methods</a> · <a href="#contribute">Suggest a correction</a></p>`;

// Keep the original score-band and missing-score URLs. A fully assessed
// incident belongs in a single band when all its exposures share that band.
const columns = [
  ["0", "Limited"],
  ["1", "Moderate"],
  ["2", "High"],
  ["3", "Very high"],
  ["vary", "Different levels", "Varies"],
  ["partial", "Partly assessed", "Partial"],
  ["4", "No rating"],
];

export function scoreColumn(r) {
  const coverage = harmCoverage(r);
  if (coverage === "none") return "No rating";
  if (coverage === "partial") return "Partly assessed";
  const levels = new Set(harmGroups(r).map((group) => group.band));
  return levels.size === 1 ? [...levels][0] : "Different levels";
}

const rangeLabel = (i) =>
  bands[i][0] === "Unknown"
    ? "Unclassified"
    : bands[i][2].replace("100k", "100,000");

function rangeHeading(i) {
  const label = rangeLabel(i);
  const full = label === "Unclassified" ? "Size unclassified" : label + (i === 0 ? " person" : " people");
  const compact = label === "Unclassified" ? "No band" : label.replace("100,000–999,999","100k–999k").replace("10,000–99,999","10k–99k").replace("1 million+","1m+");
  return `<th scope="row" aria-label="${full}"><span class="row-size">${label.replace("–","–<wbr>")}</span><span class="row-short">${compact.replace("–","–<wbr>")}</span><span class="row-people">${full}</span></th>`;
}

import { breakdown, coverage as ratingCoverage } from "./coverage.js";
export function impactPage(
  root,
  records,
  params,
  pack,
  saveFile,
  { release, download, totals },
) {
  const sectors = [...new Set(records.map((r) => r.sector))].sort();
  const modes = {
    all: "All incidents",
    news: "Disclosures",
    pdpc: "PDPC publications",
  };
  let mode = Object.hasOwn(modes, params.mode) ? params.mode : "all";
  let sector = sectors.includes(params.sector) ? params.sector : "";
  let measure = params.measure === "reported" ? "reported" : "people";
  let detail = params.detail === "1" || /^g[0-9]+$/.test(params.pick || "");
  let labelled = window.matchMedia("(max-width: 540px)").matches;
  let largest = params.sort === "largest";
  let choice = params.pick || "",
    more = params.more === "1";
  root.innerHTML = `<section class="intro ip-intro">
 <h1>Scope and impact</h1><p>Compare the number of people affected with the potential harm to one person. Counts may include people outside Singapore.</p>${breakdown(totals || ratingCoverage(records))}</section>
 <div class="ip-controls"><div class=views>${Object.entries(modes)
   .map(([k, label]) => `<button data-mode="${k}">${label}</button>`)
   .join("")}</div>
 <select aria-label="Impact sector"><option value="">All sectors</option>${sectors.map((x) => `<option>${esc(x)}</option>`).join("")}</select></div>
 <div class="impact-selection"><span id="impact-count" role="status"></span>
 <button id="impact-export">Incidents (CSV) ↓</button>
 <button id="impact-ratings">Harm ratings (CSV) ↓</button></div>
 <div id="impact-body"></div>
 <div class="impact-downloads"><a href="${origin}releases/${release.version}/harm.csv" download>All harm ratings (CSV) ↓</a>
 <button class="ip-save">All incident ratings, v1 (CSV) ↓</button></div>
 <div class="sg-onward"><a href="${location.protocol === "file:" ? origin : "/"}${personalHarmPath}">How we assess personal harm →</a><a href="#register">Browse the incident timeline →</a></div>`;
  const $ = (sel) => root.querySelector(sel);
  const body = $("#impact-body");
  const state = () => ({
    mode,
    sector,
    pick: choice,
    detail: detail ? 1 : null,
    sort: largest ? "largest" : null,
    measure: measure === "reported" ? measure : null,
    more: more ? 1 : null,
  });
  const sync = () => history.replaceState(null, "", pack("impact", state()));
  const url = (r) => esc(pack(r.id, { from: "impact", ...state() }));
  const exportsFor = (selection, displayAmount) => {
    const n = selection.length;
    $("#impact-count").textContent = choice
      ? n + (n === 1 ? " incident selected" : " incidents selected")
      : "";
    const items = $("#impact-export");
    const ratings = $("#impact-ratings");
    items.disabled = ratings.disabled = !n;
    const hash = pack("impact", state());
    const filename = "safesg-" + release.version;
    items.onclick = n
      ? () =>
          download(
            filename + "-impact.csv",
            selectedImpact(selection, {
              release,
              hash,
              mode,
              choice,
              displayAmount,
            }),
          )
      : null;
    ratings.onclick = n
      ? () =>
          download(
            filename + "-ratings.csv",
            selectedHarm(selection, { release, hash }),
          )
      : null;
  };
  const draw = () => {
    const rows = viewRows(records, mode, sector),
      N = rows.length;
    const groups = new Map();
    const add = (id, label, list) => {
      groups.set(id, { label, list });
      return list.length;
    };
    root
      .querySelectorAll("[data-mode]")
      .forEach((b) => b.setAttribute("aria-pressed", b.dataset.mode === mode));
    if (!N) {
      choice = "";
      sync();
      exportsFor([]);
      body.innerHTML =
        "<p>No incidents in this selection. Choose another sector or timeline.</p>";
      return;
    }
    const cell = (i, j) => "m" + i + "-" + columns[j][0];
    const byScore = new Map(columns.map(([, label]) => [label, []]));
    for (const r of rows) byScore.get(scoreColumn(r)).push(r);
    const grid = bands.map(([k], i) =>
      columns.map(([, label], j) =>
        add(
          cell(i, j),
          (k === "Unknown"
            ? "Unclassified"
            : rangeLabel(i) + (i === 0 ? " person" : " people")) +
            " · " +
            label,
          byScore.get(label).filter((r) => r.profile.scale.band === k),
        ),
      ),
    );
    // Existing shared links to the former Mixed column still open their
    // original set without adding it to the totals a second time.
    const legacy = /^m([0-7])-group$/.exec(choice);
    if (legacy) {
      const i = Number(legacy[1]);
      add(
        choice,
        rangeLabel(i) + " · Multiple exposures",
        rows.filter(
          (r) =>
            r.profile.scale.band === bands[i][0] &&
            ["all", "partial"].includes(harmCoverage(r)),
        ),
      );
    }
    const max = Math.max(
      1,
      ...grid.slice(0, -1).flatMap((row) => row.slice(0, -1)),
    );
    const count = rows.filter((r) => r.profile.scale.people).length,
      rated = N - byScore.get("No rating").length;
    const tile = (n, i, j) => {
      const id = cell(i, j),
        label = columns[j][1],
        muted = bands[i][0] === "Unknown" || label === "No rating";
      const intensity = n ? Math.min(5, Math.ceil(5 * Math.sqrt(n / max))) : 0;
      return `<td data-level="${label}"><button data-key="${id}" class="${muted ? "gap" : "heat" + intensity}" aria-label="${groups.get(id).label}, ${n} ${n === 1 ? "incident" : "incidents"}" ${n ? "" : "disabled"}>${n || "–"}</button></td>`;
    };
    const bar = (id, label, list, den = N) => {
      const n = add(id, label, list);
      return `<button class="ip-bar" data-key="${id}" ${n ? "" : "disabled"}><span>${esc(label)}</span><i><i style="width:${(100 * n) / den}%"></i></i><b>${n}</b></button>`;
    };
    const sorted = (prefix, labels, fn) =>
      labels
        .map((l, i) => [l, i, rows.filter((r) => fn(r, l))])
        .sort((a, b) => b[2].length - a[2].length)
        .map(([l, i, list]) => bar(prefix + i, l, list))
        .join("");
    const covered = coverage
      .map(([label, test], i) => {
        const id = "cg" + i,
          missed = add(
            id,
            label + " · missing evidence",
            rows.filter((r) => !test(r)),
          );
        return `<div class="ip-measure">${bar("c" + i, label, rows.filter(test))}<button class="ip-gap" data-key="${id}" aria-label="${esc(label)}, ${missed} gaps" ${missed ? "" : "disabled"}>${missed}</button></div>`;
      })
      .join("");
    const linked = rows.filter((r) => r.profile.facts.suppliers?.length);
    const key = measure === "people" ? "population_scope" : "scope";
    const simple = measure === "people" && !detail;
    const labels = simple
      ? [...overviewGroups]
      : groupLabels.filter(
          ([s]) => measure === "people" || s !== "Other figures only",
        );
    if (rows.some((r) => r.geography[key] === "Separate groups"))
      labels.push(["Separate groups", "Separate groups"]);
    const localRows = rows.filter((r) => localFigures(r).length);
    const sets = labels.map(([v, l], i) => {
      const list = rows.filter(
        (r) =>
          (simple ? overviewScope(r.geography[key]) : r.geography[key]) === v,
      );
      return {
        id: simple
          ? ["gGroup", "gService", "gAcross", "gUnlocated", "gMissing"][i]
          : "g" + i,
        label: l,
        list,
      };
    });
    const peak = Math.max(1, ...sets.map((s) => s.list.length));
    const geo = `<section class="ip-geo" aria-labelledby="where"><div class="geo-layout"><div>
    <h2 id="where">Who was affected?</h2>
    <div class="views" role="group" aria-label="Geographic measure"><button data-measure="people" aria-pressed="${measure === "people"}">People</button><button data-measure="reported" aria-pressed="${measure === "reported"}">Reported figures</button></div>
    <p>${measure === "people" ? `We can assign a size range to <b>${count} of ${N}</b> incidents. A Singapore service can include overseas users.` : `Figures may refer to accounts, bookings or records.`}</p>
    <button class="geo-local" data-key="gLocal" ${localRows.length ? "" : "disabled"}>See Singapore figures and subsets · <b>${add("gLocal", "Singapore figures and subsets", localRows)}</b> ↗</button>
    <button class="geo-save">All geography data (CSV) ↓</button></div>
    <div class="geo-bars"><div class=k>Incidents by scope</div>${sets.map(({ id, label, list }) => bar(id, label, list, peak)).join("")}
    ${measure === "people" ? `<button class="geo-detail" aria-expanded="${detail}">${detail ? "Show summary" : "Show full breakdown"} ${detail ? "↑" : "↓"}</button>` : ""}</div></div>
    <div data-result="g"></div></section>`;
    const displayAmount = (r) => {
      if (choice === "gLocal") {
        const local = localFigures(r)[0];
        return local ? impact({ impact: local }) : "";
      }
      if (choice.startsWith("g") && measure === "people") {
        if (!r.profile.scale.people && r.impact) return impact(r);
        return populationText(r, true);
      }
      if (choice.startsWith("g") && measure === "reported" && r.impact)
        return impact(r);
      if (!r.profile.scale.people && !r.impact && r.figures?.length)
        return "Separate figures";
      return r.profile.facts.people
        ? number(r.profile.scale.people) +
            (r.profile.scale.people === 1 ? " person" : " people") +
            " in cited group"
        : impact(r);
    };
    const matrix = `<section class="ip-matrix"><h2>People affected and potential harm</h2>
   <p class="ip-summary" role="status"><b>${N} incidents</b> · ${count} with a size range · ${rated} with at least one harm rating</p>
   <div class="ip-key"><span>Fewer <i></i> More incidents</span><span><em></em> Unclassified size or no rating</span></div>
   <button class="matrix-toggle" aria-controls="impact-grid">View as labelled rows</button>
   <table id="impact-grid" aria-label="Incidents by number of people and potential privacy harm"><thead><tr><th scope=col>People</th>${columns.map(([, label, short]) => `<th scope=col aria-label="${label}">${short ? `<span class=matrix-long>${label}</span><span class=matrix-short>${short}</span>` : label}</th>`).join("")}</tr></thead>
   <tbody>${bands.map((_, i) => `<tr>${rangeHeading(i)}${grid[i].map((n, j) => tile(n, i, j)).join("")}</tr>`).join("")}</tbody></table>
   <details class="explain"><summary>How to read the chart</summary>
   <p>Each incident appears once. Rows use counts or estimates. A minimum that could fall into several ranges stays unclassified. Open the incident for the reported figure. The columns show how serious the consequences could be for one person. Select a cell to see the incidents.</p>
   <p><b>Different levels</b> means the harm rating varies with the details exposed. <b>Partly assessed</b> means we could rate only some exposures. <b>No rating</b> means no current assessment is available.</p>
   <p><a href="${origin + personalHarmPath}">How SafeSG rates harm →</a></p></details><div data-result="m"></div></section>`;
    body.innerHTML =
      matrix +
      geo +
      `<div class="ip-pair"><section><h2>Information involved</h2>
   ${sorted("s", [...Object.keys(categories), "Unspecified"], (r, l) => (l === "Unspecified" ? !r.profile.groups.length : r.profile.groups.includes(l)))}
   </section><section><h2>Exposure</h2>
   ${sorted("e", exposures, (r, l) => r.profile.exposure === l)}</section></div><div data-result="se"></div>
   <section class="ip-proof"><h2>Evidence coverage</h2>
   <div class="ip-lines"><div class="ip-columns"><span>Field</span><span>Recorded</span><span>Gaps</span></div>${covered}</div><div data-result="c"></div></section>
   <section class="ip-links"><h2>Providers and services</h2><p>${linked.length} linked incidents. A link does not assign fault.</p>
   <div class="ip-tree"></div></section>`;
    const matrixMode = () => {
      $("#impact-grid").classList.toggle("labelled", labelled);
      $(".matrix-toggle").textContent = labelled
        ? "View as matrix"
        : "View as labelled rows";
      $(".ip-key").hidden = labelled;
    };
    $(".matrix-toggle").onclick = () => {
      labelled = !labelled;
      matrixMode();
    };
    matrixMode();
    body.querySelectorAll("[data-measure]").forEach(
      (b) =>
        (b.onclick = () => {
          if (b.dataset.measure === measure) return;
          const anchor = b.getBoundingClientRect().top;
          measure = b.dataset.measure;
          choice = "";
          draw();
          const next = body.querySelector('[data-measure="' + measure + '"]');
          next.focus({ preventScroll: true });
          window.scrollBy(0, next.getBoundingClientRect().top - anchor);
        }),
    );
    if ($(".geo-detail"))
      $(".geo-detail").onclick = () => {
        const anchor = $(".geo-detail").getBoundingClientRect().top;
        detail = !detail;
        choice = "";
        draw();
        const btn = $(".geo-detail");
        btn.focus({ preventScroll: true });
        window.scrollBy(0, btn.getBoundingClientRect().top - anchor);
      };
    $(".geo-save").onclick = () => saveFile("geography.csv");
    if (!groups.has(choice) || !groups.get(choice).list.length) choice = "";
    function display() {
      sync();
      body
        .querySelectorAll("[data-key]")
        .forEach((b) =>
          b.setAttribute("aria-pressed", String(choice === b.dataset.key)),
        );
      body
        .querySelectorAll("[data-result]")
        .forEach((box) => (box.innerHTML = ""));
      let selection = rows;
      if (choice) {
        const box = $(`[data-result*="${choice[0]}"]`),
          { label, list } = groups.get(choice);
        const geoView = choice.startsWith("g");
        const peopleView =
          geoView && measure === "people" && choice !== "gLocal";
        const sortable = peopleView && list.some((r) => r.profile.scale.people);
        const arranged =
          sortable && largest
            ? [...list].sort(
                (a, b) =>
                  (b.profile.scale.people || 0) - (a.profile.scale.people || 0),
              )
            : list;
        selection = arranged;
        const description = (r) => {
          if (choice === "gLocal") {
            const f = localFigures(r)[0];
            if (f.role === "Separate figure" || f.role === "Population basis")
              return f.label;
            if (r.geography.scope !== r.geography.population_scope)
              return r.title;
          }
          return (
            ((peopleView || choice === "gLocal") &&
              r.geography.population_group) ||
            r.title
          );
        };
        const subtext = (r) => {
          if (!geoView) return level(r) || scoreColumn(r);
          if (choice === "gLocal") return scopeLabel(localFigures(r)[0].scope);
          const local = localFigures(r).find(
            (f) => f.scope === "Singapore-specific",
          );
          if (
            peopleView &&
            local &&
            r.geography.population_scope !== "Singapore-specific"
          )
            return "Singapore · " + impact({ impact: local });
          if (
            peopleView &&
            r.profile.scale.people &&
            ["Unknown", "Singapore service", "Singapore-specific"].includes(
              r.geography[key],
            )
          )
            return r.profile.exposure === "Unknown"
              ? "Exposure unclear"
              : r.profile.exposure;
          if (r.geography[key] === "Unknown")
            return r.sources.length === 1
              ? "1 citation"
              : r.sources.length + " citations";
          return scopeLabel(r.geography[key]);
        };
        box.innerHTML = `<div class="ip-results" tabindex="-1"><div class="split"><b>${esc(label)} · ${list.length}</b><button aria-label="Close selection">Close ×</button></div>
      ${sortable && list.some((r) => r.profile.exposure === "Loss of access") ? `<p class="note">Loss of access means people’s records became unavailable. It does not establish that anyone took a copy.</p>` : ""}
      ${sortable ? `<label class="geo-order">Sort by <select aria-label="Sort incidents"><option value="date">Newest first</option><option value="largest" ${largest ? "selected" : ""}>Most people affected</option></select></label>` : ""}
      <ol>${arranged.map((r) => `<li>${stamp(r, mode)}<a class="company" href="${url(r)}">${brand(r)}${esc(r.organisation)}<small>${esc(description(r))}</small></a><span>${esc(displayAmount(r))}<small>${esc(subtext(r))}</small></span></li>`).join("")}</ol></div>`;
        if (sortable)
          box.querySelector("select").onchange = (e) => {
            largest = e.target.value === "largest";
            display();
            box.querySelector("select").focus({ preventScroll: true });
          };
        box.querySelector("button").onclick = () => {
          const old = $(`[data-key="${choice}"]`);
          choice = "";
          display();
          (old || $(".matrix-toggle")).focus();
        };
      }
      exportsFor(selection, displayAmount);
      const tree = $(".ip-tree");
      tree.innerHTML =
        linked
          .slice(0, more ? undefined : 5)
          .map(
            (r) =>
              `<div>${stamp(r, mode)}<a href="${url(r)}">${esc(r.profile.facts.suppliers[0].provider)}&nbsp;↗</a><ul>${r.profile.facts.suppliers.map((s) => `<li><a href="${esc(s.source)}" target="_blank" rel="noreferrer">${esc(s.service)}&nbsp;↗</a></li>`).join("")}</ul></div>`,
          )
          .join("") +
        (linked.length > 5
          ? `<button>${more ? "Show fewer" : "Show all " + linked.length + " incidents"}</button>`
          : "");
      if (tree.querySelector("button"))
        tree.querySelector("button").onclick = () => {
          more = !more;
          display();
          tree.querySelector("button").focus({ preventScroll: true });
        };
    }
    body.querySelectorAll("[data-key]").forEach(
      (b) =>
        (b.onclick = () => {
          choice = b.dataset.key === choice ? "" : b.dataset.key;
          display();
          if (choice) {
            $(".ip-results").focus({ preventScroll: true });
            $(".ip-results").scrollIntoView({ block: "start" });
          }
        }),
    );
    display();
  };
  root.querySelectorAll("[data-mode]").forEach(
    (b) =>
      (b.onclick = () => {
        mode = b.dataset.mode;
        choice = "";
        more = false;
        draw();
      }),
  );
  $("select").value = sector;
  $("select").onchange = (e) => {
    sector = e.target.value;
    choice = "";
    more = false;
    draw();
  };
  $(".ip-save").onclick = () => saveFile("impact.csv");
  draw();
  if (choice) $(".ip-results")?.scrollIntoView({ block: "start" });
}

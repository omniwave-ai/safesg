import { harmLabel } from "./harm-label.js";
import { origin, personalHarmPath } from "./pages.js";
import { brand } from "./reading.js";
import {
  groupLabels,
  scopeLabel,
  localFigures,
  overviewGroups,
  overviewScope,
  populationText,
} from "./geography.js";
import { esc, format, impact, dayOf } from "./model.js";
import { bands, categories, levels, exposures } from "./impact.js";

const number = (n) => n.toLocaleString("en-SG");
const date = (r, mode) => dayOf(r, mode) || r.regulatory.published;
const stamp = (r, mode) =>
  `<time datetime="${date(r, mode)}">${format(date(r, mode))} <small>${mode === "pdpc" || !r.disclosed ? "PDPC" : "Disclosure"}</small></time>`;
const coverage = [
  ["Data types", (r) => !!r.information.length],
  ["Exposure or disruption", (r) => r.profile.exposure !== "Unknown"],
  ["Any reported amount", (r) => r.geography.scope !== "Undisclosed"],
  ["Population estimate", (r) => !!r.profile.scale.people],
  ["Potential harm rating", (r) => r.profile.severity !== "Unassessed"],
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
export function profileDetail(r, cite) {
  const g = r.geography;
  const p = r.profile,
    f = p.facts;
  const s = p.scale;
  const people = s.people
    ? `${s.band} · ${s.qualifier === "exact" ? "" : s.qualifier + " "}${number(s.people)} ${s.people === 1 ? "person" : "people"}`
    : s.basis === "Lower bound only"
      ? impact(r)
      : s.basis === "No total reported" ? "No total reported" : "Unknown";
  const secondary = g.population_group
    ? `<small>${esc(g.population_group)}</small>`
    : s.basis === "Reported population" || s.basis === people
      ? ""
      : `<small>${esc(s.basis)}</small>`;
  const reported = (f.consequences || [])
    .map((n) => `<p>${esc(n.label)}${cite(n.source, "Documented effect")}</p>`)
    .join("");
  const links = (f.suppliers || [])
    .map(
      (n) =>
        `<p>${esc(n.provider)} → ${esc(n.service)}${cite(n.source, "Provider link")}</p>`,
    )
    .join("");
  return `<section class="ip-card"><div class="ip-title"><h2>Scope and impact</h2><a href="#method">Rating rules ↗</a></div>
 <div class="ip-scale"><div><span>People affected</span><strong>${esc(people)}</strong>${secondary}${s.people ? `<small>${esc(scopeLabel(g.population_scope))}</small>` : ""}${s.source ? cite(s.source, "Scale") : ""}</div>
 <div><span>Exposure</span><strong>${esc(p.exposure)}</strong>${p.exposure === "Possible exposure" && p.confidence === "Possible" ? "" : "<small>" + esc(p.confidence) + "</small>"}${cite(p.source, "Exposure")}</div>
 <div><span>Potential privacy harm</span><strong>${esc(harmLabel(r))}</strong>${p.severity === "Unassessed" ? "" : "<small>Provisional SafeSG rating</small>"}</div></div>
 <div class="geo-evidence"><h3>Who was affected?</h3>
 <p>${esc(g.basis)}${cite(g.source, "Geographic evidence")}</p>
 ${g.comparisons.length ? `<details><summary>Compare sources (${g.comparisons.length})</summary>${g.comparisons.map((c) => `<p><b>${esc(c.relation)}</b> · ${esc(c.note)}${cite(c.source, "Comparison")}</p>`).join("")}</details>` : ""}</div>
 ${f.scope_note ? `<p class="scope-note"><b>What the source establishes</b> · ${esc(f.scope_note.label)}${cite(f.scope_note.source, "Scope")}</p>` : ""}
 <p>${esc(p.reason)}${p.information_source ? cite(p.information_source, "Information types") : ""}</p>
 ${p.possible ? `<p><b>Possible consequence</b> · ${esc(p.possible)}.</p>` : ""}
 <p class="harm-explainer"><a href="${origin + personalHarmPath}">How we’re testing a personal harm score →</a></p>
 ${reported ? `<h3>Reported effects</h3>${reported}` : ""}
 ${links ? `<h3>Provider and service</h3>${links}` : ""}
</section>`;
}
export const methodology = `<h1>Methodology</h1>
<p>We follow each Singapore-linked case over time. Updates keep the same ID. Retailers with separate customer notices can share a supplier breach. We keep the original sources, dates and units so you can check what a figure means.</p>
<h2>What counts as an incident?</h2>
<p>We include documented loss of access, alteration, loss or exposure of personal data and credible reports of possible exposure involving people in Singapore, a Singapore organisation or a local service. General warnings, unsupported claims and outages alone are excluded.</p>
<details class="explain"><summary>Evidence labels and examples</summary>
<p><b>Confirmed</b> means an organisation or authority acknowledged the incident, directly or through reporting. <b>Reported</b> means personal information may have been involved. The labels do not assign fault. A decision may describe lost access to files without evidence of theft.</p>
<p><a href="#SG-0021">MoneySmart</a> reported an incident affecting Singapore and Hong Kong. A regional total cannot tell us how many people in Singapore were affected.</p>
<p>For <a href="#SG-3225">Love, Bonito in 2019</a>, 4,474 people in Singapore were part of the 5,561 customers overall. A <a href="#SG-0026">separate disclosure in July 2026</a> gave no total. <a href="#register?days=0&amp;q=lovebonito">Compare the two incidents →</a></p></details>
<h2>How do we check evidence?</h2>
<p>We look for public notices, company filings, official findings and original reporting. Two articles quoting one statement can support the same claim without independently confirming it.</p>
<p>Automated tools and AI flag possible matches and changes for private review. Publication is separate. This research edition has yet to receive independent review of the full dataset. <a href="#sources">See source coverage</a>.</p>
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
<p>Scale describes the group in the source. The provisional harm rating describes potential harm to one person.</p>
<h2>People affected</h2>
<p>In the combined view, we sort by disclosure date and use the regulatory publication date when disclosure is unknown. We use exact or approximate population counts, including explicitly described groups such as patients or employees. We leave accounts, users, profiles, sessions, letters, customer records and bookings in their original units. A count can refer to a loss of access alone. The scale and potential privacy rating can concern different subsets, so the rating cannot be applied to every person in the count. If the headline measures something else, we use a specific group supported by evidence and identify it in the record. A confirmed sample cannot establish the total exposed.</p>
<table><thead><tr><th>Scale</th><th>People</th></tr></thead><tbody>${bands.map(([k, , range]) => `<tr><td>${k}</td><td>${range}</td></tr>`).join("")}</tbody></table>
<p>Possible totals, upper bounds and figures for people at risk stay unclassified. When sources identify multiple groups, we may use one explicitly documented group for the chart. Its label and the other reported figures remain visible on the incident page. A lower bound can establish the top band if it already reaches one million. Estimates retain their qualifier. Counts may include other countries. A Singapore service does not establish residency. We never add overlapping groups or sum people across incidents.</p>
<h2>Potential harm to a person</h2>
<p>The labels are SafeSG’s interpretation of the recorded fields and circumstances. We draw on <a href="https://www.enisa.europa.eu/sites/default/files/publications/Data%20breach%20severity%20methodology_1.0.pdf">ENISA’s severity guidance</a> for data context, identifiability and the circumstances of exposure. These labels have no official standing. We do not calculate ENISA scores.</p>
<ul><li><b>Insufficient information</b> (Unassessed in the data) covers possible exposure, missing or uncertain data types and loss of use or alteration without evidence of disclosure. Unassessed incidents can still cause serious harm.</li>
<li><b>Very high</b> requires copying, sale listings or public release, an identifying field and a combination of sensitive categories, or named health information.</li>
<li><b>High</b> requires an identifying field alongside a sensitive category. An identity document can meet both conditions.</li>
<li><b>Low</b> requires an explicitly limited audience and only a name or contact field.</li>
<li><b>Moderate</b> covers other documented exposure with identifying, sensitive, location, image or account information. Other cases remain unassessed.</li></ul>
<p>Identifying fields are names, identity documents, email addresses and contact details. Sensitive categories here are identity documents, financial data, bank details, health context and password data. Bank details and financial data count as one category. These are broad proxies. Different fields may concern different subsets. Protections, ease of identification, audience and subsequent misuse need editorial review.</p>
<aside class="harm-pilot"><strong>Research pilot</strong><p>We’re testing a four-factor score for each affected group. See how it works in Singapore’s HIV Registry case.</p><a href="${origin + personalHarmPath}">How the pilot works →</a></aside>
<h2>How we use VERIS</h2><p>The <a href="https://github.com/vz-risk/veris">VERIS schema</a> guides our questions about the actor, action, asset and effect. SafeSG uses independent categories. These records are not validated VERIS exports. VERIS and Verizon do not endorse this project.</p>
<details class="explain"><summary>How to read the categories</summary><p><b>Possession</b> indicates possible exposure. It cannot establish that anyone read the data. <b>Confidentiality</b> means actual access or disclosure. <b>Availability</b> covers lost access. <b>Integrity</b> covers unauthorised changes. An unknown value means the review could not establish that fact.</p></details>
<h2>What the evidence supports</h2><p><a href="https://verisframework.org/attributes.html">VERIS</a> informs how we distinguish access or disclosure, loss of control, alteration and loss of use. Publicly disclosed means personal data appeared in public. A public listing for sale does not establish that a sale took place. The harm rating is provisional. We show one principal exposure in the chart. The record retains all assessed effects.</p>
<p>Direct source and attributed report describe the source used for exposure. Possible and undetermined flag uncertainty about the exposure itself. A source may support one claim while leaving other questions open. Coverage shows what has been coded so far. A missing supplier link or consequence means we have no coded finding.</p>
<h2>Singapore context</h2><p>Singapore’s <a href="https://sso.agc.gov.sg/Act/PDPA2012?ProvIds=pr26B-">PDPA section 26B</a> treats significant harm and significant scale as separate tests. The <a href="https://sso.agc.gov.sg/SL/PDPA2012-S64-2021?DocDate=20241014">notification regulations</a> prescribe 500 affected individuals for significant scale. Our bands make no finding about notification obligations or compliance.</p>
<p><a href="#impact">Explore the records →</a> · <a href="#contribute">Suggest a correction</a></p>`;

export function impactPage(root, records, params, pack, download) {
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
  let labelled = false;
  let largest = params.sort === "largest";
  let choice = params.pick || "",
    more = params.more === "1";
  root.innerHTML = `<section class="intro ip-intro">
 <h1>Scope and impact</h1><p>Population estimates can include people outside Singapore. Harm ratings are provisional.</p></section>
 <div class="ip-controls"><div class=views>${Object.entries(modes)
   .map(([k, label]) => `<button data-mode="${k}">${label}</button>`)
   .join("")}</div>
 <select aria-label="Impact sector"><option value="">All sectors</option>${sectors.map((x) => `<option>${esc(x)}</option>`).join("")}</select></div>
 <div id="impact-body"></div>
 <button class="ip-save">Download all impact data (CSV) ↓</button>`;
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
      body.innerHTML =
        "<p>No incidents in this selection. Choose another sector or timeline.</p>";
      return;
    }
    const cell = (i, j) => "m" + i + "-" + j;
    const grid = bands.map(([k], i) =>
      levels.map((l, j) =>
        add(
          cell(i, j),
          k + " scale · " + l + " potential harm",
          rows.filter(
            (r) => r.profile.scale.band === k && r.profile.severity === l,
          ),
        ),
      ),
    );
    const max = Math.max(
      1,
      ...grid.slice(0, -1).flatMap((row) => row.slice(0, -1)),
    );
    const count = rows.filter((r) => r.profile.scale.people).length,
      rated = rows.filter((r) => r.profile.severity !== "Unassessed").length;
    const tile = (n, i, j) => {
      const id = cell(i, j),
        muted = i === 7 || j === 4;
      const intensity = n ? Math.min(5, Math.ceil(5 * Math.sqrt(n / max))) : 0;
      return `<td data-level="${j === 4 ? "No rating" : levels[j] + " harm"}"><button data-key="${id}" class="${muted ? "gap" : "heat" + intensity}" aria-label="${groups.get(id).label}, ${n} incidents" ${n ? "" : "disabled"}>${n || "–"}</button></td>`;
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
    <p>${measure === "people" ? `Sources give a count or estimate for <b>${count} of ${N}</b> incidents. A Singapore service can include overseas users.` : `Figures may refer to accounts, bookings or records.`}</p>
    <button class="geo-local" data-key="gLocal" ${localRows.length ? "" : "disabled"}>See Singapore figures and subsets · <b>${add("gLocal", "Singapore figures and subsets", localRows)}</b> ↗</button>
    <button class="geo-save">Download geography CSV ↓</button></div>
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
    const matrix = `<section class="ip-matrix"><h2>Scale and potential harm</h2>
   <p class="ip-summary" role="status"><b>${N} incidents</b> · ${count} with a population estimate · ${rated} with a provisional rating</p>
   <button class="matrix-toggle" aria-controls="impact-grid">View as labelled rows</button>
   <table id="impact-grid" aria-label="Incidents by number of people and potential privacy harm"><thead><tr><th scope=col>People</th>${levels.map((l) => `<th scope=col>${l === "Unassessed" ? "No rating" : l}</th>`).join("")}</tr></thead>
   <tbody>${bands.map(([k, , range], i) => `<tr><th scope=row><span>${i === 7 ? "No count" : k}</span><small>${range}</small></th>${grid[i].map((n, j) => tile(n, i, j)).join("")}</tr>`).join("")}</tbody></table>
   <div class="ip-key"><span>Fewer <i></i> More incidents</span><span><em></em> Missing count or rating</span></div>
   <details class="explain"><summary>How to read the ratings</summary><p>Scale includes people affected by disruption alone. A missing rating means the evidence was insufficient to assess privacy harm. People in the reported group can face different risks. <a href="#method">See the rating rules →</a></p><p><a href="${origin + personalHarmPath}">Research pilot · How the four factors work →</a></p></details><div data-result="m"></div></section>`;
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
    $(".geo-save").onclick = () => download("geography.csv");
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
          if (!geoView) return r.profile.severity;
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
          old.focus();
        };
      }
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
  $(".ip-save").onclick = () => download("impact.csv");
  draw();
  if (choice) $(".ip-results")?.scrollIntoView({ block: "start" });
}

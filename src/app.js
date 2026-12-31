import { localFinding, widerContext, readingLinks } from "./patterns.js";
import { aboutPage, newsroom, editorial } from "./reference.js";
import { researchPage } from "./research.js";
import briefs from "../data/briefs.json" with { type: "json" };
import { chartCSV } from "./chart-export.js";
import { installHarm } from "./harm-label.js";
import { origin, pagesMeta, guide, incidentTitle } from "./pages.js";
import { bindTicker, bindFollowups, discoveryPosition, recentEvents } from "./ticker.js";
import { guidanceList, singaporeDay } from "./advisories.js";
import { catalogue } from "./catalogue.js";
import { batches, batchSize, cancelPreload } from "./batches.js";
import { dateLabel, statuses, timelineChart } from "./timeline-chart.js";
import { exploreRegister } from "./pathways.js";
import { homeReading } from "./register-links.js";
import { heading, incidentPath, story } from "./heading.js";
import { mountLibrary, libraryPages } from "./library.js";
import {
  bindContribution,
  contributionLink,
  contributionPage,
} from "./contribute.js";
import { mountExplorer } from "./explorer.js";
import { bindSuggestions, nameIndex } from "./timeline-search.js";
import { matchNames } from "./organisation.js";
import { noticesPage, noticeData, noticeLabel, originalNotice } from "./notices.js";
import {
  brand,
  searchBox,
  resetButton,
  caption,
  orders,

  orderRows,
} from "./reading.js";
import { impactPage, methodology } from "./impact-view.js";
import { scanIntervalHours } from "./scanner.js";
import { healthHTML, timingSection, effectSection } from "./insights.js";
import { intervals } from "./claims.js";
import {
  compactName,
  countLabel,
  searchRecords,
  dayOf,
  fourWeeks,
  format,
  select,
  buckets,
  csv,
  evidenceCSV,
  revisionsCSV,
  timingCSV,
  geographyCSV,
  impactCSV,
  esc,
} from "./model.js";
import { contextCSV } from "./incident-context.js";
import { detail } from "./detail.js";
const $ = (id) => document.getElementById(id);
const payload = JSON.parse($("payload").textContent);
installHarm(payload.harm);
const { release, merges, schema, requests, health, rss, checksums, editions } =
  payload;
let { records, archive } = payload;
const store = catalogue(payload);
const { through } = release,
  content = $("content"),
  end = format(through);
let ticker;
const recentDay = () =>
  location.protocol === "file:"
    ? release.updates_through || through
    : singaporeDay();
const countBy = (list, field) => {
  const counts = new Map();
  list.forEach((r) =>
    [r[field]].flat().forEach((k) => counts.set(k, (counts.get(k) || 0) + 1)),
  );
  return [...counts].sort(([a, n], [b, m]) => m - n || a.localeCompare(b));
};
const sectors = countBy(records, "sector")
  .map((x) => x[0])
  .sort();
const fields = countBy(records, "information")
  .map((x) => x[0])
  .sort();
const publications = (rows) =>
  new Set(rows.map((r) => r.regulatory?.publication_url).filter(Boolean)).size;
const names = ["news", "occurred", "pdpc"];
const dateViews = {
  listed: "All incidents",
  news: "Disclosures",
  pdpc: "PDPC publications",
  occurred: "Incident dates",
};
const dateLabels = {
  listed: "listing",
  news: "disclosure",
  occurred: "incident",
  pdpc: "publication",
};
const periods = [7, fourWeeks, 90, 365, 0],
  periodsText = ["7 days", "4 weeks", "90 days", "1 year", "All time"];
const outcomes = [
  "Voluntary undertaking",
  "Financial penalty",
  "Warning",
  "Directions",
  "No PDPA breach found",
];
const all = (mode) => select(records, through, { mode });
// Both effects settle on the base style. No inline commit is needed when
// switching to Follow-ups hides an animating result or chart.
const move = (el, frames, duration) => {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (const node of typeof el === "string" ? content.querySelectorAll(el) : [el]) {
    node.animate?.(frames, { duration, easing: "cubic-bezier(.22,1,.36,1)" });
  }
};
const pack = (page, obj = {}) => {
  const params = new URLSearchParams(
    Object.entries(obj).filter(
      ([k, v]) => v !== null && v !== undefined && v !== "",
    ),
  );
  return "#" + page + (params.size ? "?" + params : "");
};
const options = (a, v) =>
  a
    .map(
      (x) =>
        "<option " + (v === x ? "selected" : "") + ">" + esc(x) + "</option>",
    )
    .join("");
const parsed = () => {
  const [page, qs] = location.hash.slice(1).split("?");
  return [page || "register", Object.fromEntries(new URLSearchParams(qs))];
};
const go = (page, params) => {
  location.hash = pack(page, params);
};
const title = (t) => {
  const [route] = parsed();
  const entry = Object.hasOwn(pagesMeta, route) ? pagesMeta[route] : null;
  document.title = (entry ? entry[0] : t) + " · SafeSG";
};
function download(name, text) {
  const a = document.createElement("a");
  a.download = name;
  a.href = URL.createObjectURL(
    new Blob([text], {
      type: name.endsWith("csv")
        ? "text/csv;charset=utf-8"
        : name.endsWith("xml")
          ? "application/rss+xml"
          : "application/json",
    }),
  );
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
const json = (v) => JSON.stringify(v, null, 2) + "\n";
// Derive a separate, publisher-specific order without changing citation numbers.
function byPublisher(publisher) {
  return records
    .map((r) => ({
      id: r.id,
      organisation: r.organisation,
      sources: r.sources
        .filter((s) => s.publisher === publisher)
        .sort((a, b) => (b.published || "").localeCompare(a.published || "")),
    }))
    .filter((row) => row.sources.length)
    .sort(
      (a, b) =>
        (b.sources[0].published || "").localeCompare(
          a.sources[0].published || "",
        ) || a.id.localeCompare(b.id),
    );
}
const pages = {
  guide,
  get notices() {
    return noticesPage(records, through);
  },
  method: methodology + editorial,
  get newsroom() {
    return newsroom(
      records,
      release,
      location.protocol === "file:" ? "https://breaches.01-digital.com/" : "",
    );
  },
  get research() {
    return researchPage(
      release,
      briefs,
      location.protocol === "file:" ? "https://breaches.01-digital.com/" : "",
      records,
    );
  },
  get sources() {
    const urls = new Map(
      records.flatMap((r) => r.sources.map((s) => [s.url, s.publisher])),
    );
    const sourceCounts = countBy(
      [...urls.values()].map((publisher) => ({ publisher })),
      "publisher",
    );

    return `<h1>Sources &amp; coverage</h1>
 <p>${urls.size} sources covering ${records.length} incidents through ${end}${release.updates_through && release.updates_through > through ? ", with follow-ups through " + format(release.updates_through) : ""}.</p>
 <h2>How we count</h2><p>The timeline shows ${all("news").length} incidents by public disclosure date and ${records.length - all("news").length} by PDPC publication date. We know when ${all("occurred").length} incidents happened.</p>
 <p>These are selected public records. Some incidents never become public. <a href="#method">How we verify dates and figures →</a></p>
 <div id=health></div><h2>Where the evidence comes from</h2><p>We use company notices, public filings, government statements, <a href="https://www.pdpc.gov.sg/organisations/regulations-decisions/enforcement-decisions">PDPC decisions</a> and independent reporting.</p>
 <details class="explain"><summary>How we check sources and outages</summary><p>The scanner checks news feeds every 15 minutes. Every ${scanIntervalHours} hours, we check official notices and news reports for new breaches and corrections. The scanner reads publishers directly, including <a href="https://www.channelnewsasia.com/rss">CNA</a>, <a href="https://www.straitstimes.com/singapore">The Straits Times</a>, <a href="https://mothership.sg/">Mothership</a> and <a href="https://mustsharenews.com/">MS News</a>. Codex checks original sources and compares each report with earlier cases before publishing. We hold uncertain matches for human review.</p><p>Service monitors help us spot outages. An outage alone cannot establish a data breach. We keep outage observations separate from incident counts.</p><p>Scanner online means the source checks and core processing finished successfully within eight hours. Individual articles can still be unavailable. The archive and downloads keep the scan recorded with each edition.</p></details>
 <div class="sourceList">${sourceCounts
   .map(
     ([p, n]) =>
       `<details data-publisher="${esc(p)}"><summary>${esc(p)} <span>${n}</span></summary></details>`,
   )
   .join("")}</div>
 <h2>What is missing?</h2><p>Some breaches surface years later or stay private. Some <a href="#archive">PDPC publications</a> have no linked incident. <a href="#contribute">Help fill the gaps →</a></p>`;
  },
  get data() {
    return `<details class="explain all-files"><summary>All files and download options</summary><p>All ${countLabel(records.length, "incident")} through ${end} · Edition ${release.version}</p>
 <p><a href="#research">Research downloads</a> · <a href="#api">Build with the API</a> · <a href="#newsroom">For journalists</a> · <a href="#releases">Compare editions</a> · <a href="#method">Methodology</a></p>
 <p><b>Incident accounts</b> · <button data-file="incident-context.csv">CSV ↓</button> <button data-file="incident-context.json">JSON ↓</button></p>
 <p><b>Personal harm scores</b> · <a href="${origin}harm.csv" download>CSV ↓</a> · <a href="${origin}api/v2/harm.json">JSON</a><br>Count distinct incident IDs. One incident can have several groups. The Impact CSV uses these bands for rated groups. See harm.csv for each group. Original profile ratings are retained separately as legacy_profile_rating and in the archived v1 records.</p>
 ${briefs.length ? `<p><a href="${location.protocol === "file:" ? "https://breaches.01-digital.com/" : ""}reports/${briefs[0].quarter.toLowerCase()}">Quarterly brief · ${esc(briefs[0].headline)} →</a></p>` : ""}
 <div class=downloads>${["incidents.json", "incidents.csv", "disclosures.xml", "schema.json", "manifest.json", "publications.json", "evidence.csv", "health.json", "revisions.csv", "intervals.csv", "impact.csv", "geography.csv", "notices.json"].map((f, i) => `<button data-file="${f}">ICON_Download01 ${["Full JSON", "CSV", "RSS snapshot", "JSON Schema", "Checksums", "PDPC index", "Evidence CSV", "Collection history", "Revision log", "Intervals CSV", "Impact CSV", "Geography CSV", "Notice reviews"][i]}</button>`).join("")}</div>
 <details class="explain"><summary>How to use the files and CSVs</summary>
 <p>The filtered CSV respects your selection. Full downloads cover the whole edition. Dashes and blank values mean unknown.</p>
 <p>Use stable IDs to join versions. For merged records, follow the <code>into</code> ID under <code>merges</code>. The revision log tracks selected changes since edition 2026-12-14.4.</p>
 <p>${all("news").length} incidents have public disclosure dates. The RSS feed covers these only. ${all("pdpc").length} incidents use ${publications(records)} principal PDPC publications. Join by publication URL to the <a href="#archive">PDPC publication index</a>. Group by principal URL to count shared decisions. Some later outcomes appear only in updates.</p>
 <p>Times are in Singapore time. Dates alone imply no specific time. The intervals CSV links both dates to evidence. The evidence CSV links each claim to a publication, which may be later than the event. The notice file combines <a href="#notices">reviewed notices</a> and precautions.</p>
 <p>People can appear in more than one incident. A Singapore service may include overseas users. Never add subsets to totals or combine counts of people with accounts, bookings or records. <a href="#method">Read the assessment rules →</a></p></details>
 <details class="explain"><summary>Licences and attribution</summary><p>Original SafeSG data and documentation are available under <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. Credit SafeSG, link to the edition and licence, and indicate changes. <a href="https://github.com/omniwave-ai/safesg">Original code</a> uses the MIT licence. Third-party material, including marks and linked publications, stays with its owners.</p></details></details>`;
  },
  about: aboutPage(payload.compact === true),
  get contribute() {
    return contributionPage(records, requests, parsed()[1], pack);
  },
};
const files = {
  "incident-context.csv": () => contextCSV(records,release,payload.notes),
  "incident-context.json": () => JSON.stringify({edition:release.version,notes:payload.notes}),
  "notices.json": () => json(noticeData(records)),
  "incidents.json": () => json({ release, records, merges }),
  "incidents.csv": () => csv(records),
  "evidence.csv": () => evidenceCSV(records),
  "health.json": () => json(health),
  "revisions.csv": () => revisionsCSV(records),
  "intervals.csv": () => timingCSV(records),
  "impact.csv": () => impactCSV(records),
  "geography.csv": () => geographyCSV(records),
  "publications.json": () => json(archive),
  "disclosures.xml": () => rss,
  "schema.json": () => json(schema),
  "manifest.json": () =>
    json({
      ...release,
      records: records.length,
      sha256: checksums,
    }),
};
function saveFile(name) {
  if (!payload.compact) return download(name, files[name]());
  const link = document.createElement("a");
  link.href = name.startsWith("incident-context.") ? name : store.base + name;
  link.download = name;
  link.click();
}
function renderCoverage() {
  const panel = $("health");
  if (!panel) return;
  const open = panel.querySelector("details")?.open;
  const focused = panel.querySelector("summary") === document.activeElement;
  panel.innerHTML = healthHTML(
    window.safeSGScan ?? health,
    window.safeSGScan || !payload.compact ? Date.now() : null,
    !!window.safeSGScan,
  );
  if (open && panel.querySelector("details"))
    panel.querySelector("details").open = true;
  if (focused) panel.querySelector("summary")?.focus({ preventScroll: true });
}
window.addEventListener("safesg-scan", renderCoverage);
// Replace listeners with the plot on every filter change. A tap selects
// normally. Dragging previews the nearest non-empty period before release.
function bindChartNavigation(chart) {
 const plot=chart.querySelector(".plot");
 const bars=[...plot.querySelectorAll(".day:enabled")];
 if(!bars.length)return;
 const hint=document.createElement("output");
 hint.className="chart-preview";
 hint.hidden=true;
 chart.append(hint);
 const show=(bar)=>{
   hint.textContent=bar.getAttribute("aria-label");
   hint.hidden=false;
   plot.querySelector(".preview")?.classList.remove("preview");
   bar.classList.add("preview");
 };
 const clear=()=>{hint.hidden=true;plot.querySelector(".preview")?.classList.remove("preview")};
 plot.onfocusout=clear;
 plot.onpointerover=e=>{
   if(e.pointerType!=="mouse")return;
   const bar=e.target.closest(".day:enabled");
   if(bar)show(bar);
   else clear();
 };
 plot.onpointerleave=e=>{if(e.pointerType==="mouse")clear()};
 plot.onkeydown=e=>{
   const i=bars.indexOf(e.target);
   const next={ArrowLeft:i-1,ArrowRight:i+1,Home:0,End:bars.length-1}[e.key];
   if(i<0||next===undefined)return;
   e.preventDefault();
   const bar=bars[Math.min(bars.length-1,Math.max(0,next))];
   bar.focus({preventScroll:true});
   show(bar);
 };
 let start,selected;
 plot.onpointerdown=e=>{
   if(e.pointerType==="mouse"||!e.isPrimary)return;
   start=e.clientX;
 };
 plot.onpointermove=e=>{
   if(!e.isPrimary||start==null||(!selected&&Math.abs(start-e.clientX)<6))return;
   plot.setPointerCapture(e.pointerId);
   const distance=b=>{const box=b.getBoundingClientRect();return Math.hypot(box.x+box.width/2-e.clientX, 2*Math.max(box.top-e.clientY,e.clientY-box.bottom,0))};
   selected=bars.reduce((a,b)=>distance(a)<=distance(b)?a:b);
   show(selected);
 };
 plot.onpointercancel=()=>{start=selected=null;clear()};
 plot.onpointerup=e=>{
   if(!e.isPrimary)return;
   start=null;
   if(selected){
     const bar=selected;
     selected=null;
     clear();
     bar.click();
   }
 };
}
function relatedMatch(r, query) {
  if (!query.trim()) return "";
  const match = matchNames([r], query);
  return match?.name
    ? `<span class="match-name">${esc(match.label)} · ${esc(match.name)}</span>`
    : "";
}
function article(page, p) {
  content.innerHTML =
    (page === "data"
      ? '<section id="explorer"></section><article class="resources">'
      : "<article>") +
    pages[page] +
    "</article>";
  if (page === "notices") {
    const finder = $("notice-finder"),
      results = $("notice-matches");
    finder.oninput = () => {
      const q = finder.value.trim();
      results.replaceChildren();
      $("notice-browser").hidden = !!q;
      const url = pack("notices", { q });
      if (location.hash !== url) history.replaceState(null, "", url);
      if (!q) return;
      const list = all("listed").filter(searchRecords(q));
      const announcements = guidanceList(undefined, undefined, q);
      results.innerHTML = announcements +
        list
          .slice(0, 5)
          .map(
            (r) =>
              `<a href="${esc(pack(r.id, { from: "notices", q }))}">${brand(r)}<span>${esc(r.organisation)} · ${r.disclosed ? "Disclosed" : "PDPC"} ${format(dayOf(r, "listed"))}<small>${relatedMatch(r, q)}${esc(caption(r))} · ${esc(noticeLabel(r))}</small></span></a>${originalNotice(r)}`,
          )
          .join("") +
        (list.length > 5
          ? `<a href="${esc(pack("register", { days: 0, q }))}">All ${list.length} matches →</a>`
          : list.length || announcements
            ? ""
            : "<p>No published matches. Try another name or ID.</p>");
    };
    if (p.q) {
      finder.value = p.q;
      finder.oninput();
    }
  }
  if (page === "data") {
    mountExplorer($("explorer"), { records, release, p, pack, download });
    const files=content.querySelector(".all-files");
    files.querySelector("summary").after($("rating-download"));
  }
  for (const item of content.querySelectorAll("[data-publisher]")) {
    item.ontoggle = () => {
      if (!item.open || item.querySelector("p")) return;
      const p = item.dataset.publisher;
      item.insertAdjacentHTML(
        "beforeend",
        byPublisher(p)
          .map(
            (r) =>
              `<p><a href="#${r.id}">${esc(r.organisation)}</a> · ${r.sources
                .map(
                  (s) =>
                    '<a target="_blank" rel="noreferrer" href="' +
                    esc(s.url) +
                    '">' +
                    (s.published
                      ? (s.date_basis ? "Updated " : "") +
                        '<time datetime="' +
                        s.published +
                        '">' +
                        format(s.published) +
                        "</time>"
                      : "Supporting document") +
                    " ↗</a>",
                )
                .join(" · ")}</p>`,
          )
          .join(""),
      );
    };
  }
  renderCoverage();
  if (page === "contribute")
    bindContribution(content, records, release.version, p, download);
  title(content.querySelector("h1").textContent);
  content
    .querySelectorAll("[data-file]")
    .forEach((b) => (b.onclick = () => saveFile(b.dataset.file)));
}
function showDetail(r, p) {
  const fromList = ["worklists", "organisations", "releases"].includes(p.from);
  const back =
    p.from === "contribute"
      ? contributionLink(r, p, pack)
      : returnTo?.url.startsWith("#archive") && returnTo.id === location.hash
        ? returnTo.url
        : fromList
          ? pack(p.from, {
              q: p.q,
              task: p.task,
              group: p.group,
              before: p.before,
              after: p.after,
              page: p.page,
              id: p.org,
            })
          : p.from === "data"
            ? pack("data", { ...p, from: null })
            : p.from === "notices"
              ? pack("notices", { q: p.q })
              : p.from === "research"
                ? "#research"
                : pack(
                    p.from === "impact"
                      ? "impact"
                      : p.from === "patterns"
                        ? "patterns"
                        : "register",
                    p.mode ? p : { mode: "listed", days: 0 },
                  );
  const others = records.filter(
    (x) =>
      r.regulatory &&
      x.id !== r.id &&
      x.regulatory?.publication_url === r.regulatory.publication_url,
  );
  content.innerHTML = `<article class=detail><a class=return href="${esc(back)}">← Back to ${p.from === "contribute" ? "contribution" : back.startsWith("#archive") ? "PDPC index" : fromList ? (p.from === "worklists" ? "tasks" : p.from === "releases" ? "edition comparison" : "organisation history") : p.from === "data" ? "open data" : p.from === "notices" ? "notices" : p.from === "research" ? "research" : p.from === "impact" ? "impact" : p.from === "patterns" ? "patterns" : "timeline"}</a>${detail(r, release.version, records, payload.citations?.[r.id], payload.notes?.[r.id])}${others.map((x) => `<p>Same PDPC publication · <a href="#${x.id}">${esc(x.title)} →</a></p>`).join("")}
 <div class=downloads><button id=single>ICON_Download01 Download record</button></div></article>`;
  $("single").onclick = () => download(r.id + ".json", json(r));
  for (const link of content.querySelectorAll(".case-jumps a")) {
    link.onclick = (event) => {
      event.preventDefault();
      const section = document.getElementById(link.hash.slice(1));
      section.tabIndex = -1;
      section.focus({ preventScroll: true });
      section.scrollIntoView();
    };
  }
  title(incidentTitle(r));
}
function showArchive(p, resume) {
  title("PDPC publication index");
  const linked = new Map();
  for (const row of records) {
    for (const { publisher, url } of row.sources) {
      if (publisher !== "PDPC") continue;
      if (!linked.has(url)) linked.set(url, []);
      linked.get(url).push(row.id);
    }
  }
  const years = [
    ...new Set(archive.map((x) => x.published.slice(0, 4))),
  ].sort();
  let year = years.includes(p.year) ? p.year : "";
  content.innerHTML = `<section class="intro">
  <h1>PDPC publication index</h1>
  <p>${linked.size} of ${archive.length} decisions and undertakings link to incidents in SafeSG. A decision can document a data incident even when the PDPC found no breach of the law.</p></section>
  <div class="archive-tools filter-row">${searchBox("q", "publications")}
  <select id=state aria-label="Incident link"><option value="">All publications</option><option value="linked">Linked to incident</option><option value="unlinked">No incident linked</option></select>${resetButton()}</div>
  <div id=chart><div class="split caption"><b>Publications by year</b><div class=legend><span>Linked</span><span>No link</span></div></div><div class="plot annual" id=bars></div></div>
  <div class=split id=summary><span id=count aria-live=polite></span><button id=clear hidden></button></div><section id=reports></section>`;
  const q = $("q"),
    state = $("state");
  q.value = p.q || "";
  state.value = ["linked", "unlinked"].includes(p.state) ? p.state : "";
  function update() {
    cancelPreload();
    const tokens = q.value.trim().toLowerCase().split(/\s+/);
    const list = archive.filter((x) => {
      const ids = linked.get(x.url) || [];
      return (
        (!state.value || (state.value === "linked") === !!ids.length) &&
        tokens.every((t) =>
          [x.subject, x.type, ...ids].join(" ").toLowerCase().includes(t),
        )
      );
    });
    const groups = years.map((key) =>
      list.filter((x) => x.published.startsWith(key)),
    );
    const max = Math.max(1, ...groups.map((x) => x.length));
    $("bars").innerHTML = groups
      .map((items, i) => {
        const n = items.length,
          m = items.filter((x) => linked.has(x.url)).length;
        const pct = n ? (100 * m) / n : 0;
        return `<button class=day aria-label="${years[i]}, ${n} publications, ${m} linked" aria-pressed="${year === years[i]}" data-year="${years[i]}" ${!n && year !== years[i] ? "disabled" : ""}><i class=bar style="height:${(100 * n) / max}%;background:linear-gradient(to top,var(--series) ${pct}%,var(--series-alt) ${pct}%)">${n ? "<b>" + n + "</b>" : ""}</i><span>${years[i]}</span></button>`;
      })
      .join("");
    $("bars")
      .querySelectorAll("button")
      .forEach(
        (b) =>
          (b.onclick = () => {
            year = year === b.dataset.year ? "" : b.dataset.year;
            update();
            $("bars")
              .querySelector('[data-year="' + b.dataset.year + '"]')
              .focus({ preventScroll: true });
          }),
      );
    const visible = year ? groups[years.indexOf(year)] : list;
    $("count").textContent =
      countLabel(visible.length, "publication") +
      (year ? " in " + year : " across all years");
    $("clear").hidden = !year;
    $("clear").textContent = "Clear year ×";
    const root = $("reports");
    root.replaceChildren();
    if (!visible.length)
      root.textContent = "No publications match these filters.";
    batches(
      root,
      visible,
      (x) => {
        const ids = linked.get(x.url) || [];
        const node = document.createElement("div");
        node.className = "publication";
        node.innerHTML = `<time datetime="${x.published}">${format(x.published)}</time><div><a href="${esc(x.url)}" target="_blank" rel="noreferrer">${esc(x.subject)} ↗</a><small>${x.type === "No breach found by PDPC" ? "No PDPA breach found" : x.type}</small></div><div>${ids.length ? ids.map((id) => '<a href="#' + id + '">' + id + " →</a>").join(" ") : "No incident linked"}</div>`;
        return { node, target: node.querySelector("a") };
      },
      resume,
    );
    resume = 0;
    history.replaceState(
      null,
      "",
      pack("archive", { year, q: q.value, state: state.value }),
    );
  }
  q.oninput = state.onchange = update;
  $("clear").onclick = () => {
    year = "";
    update();
  };
  $("reset").onclick = () => {
    q.value = state.value = year = "";
    update();
  };
  update();
}

const returnLinks =
  "#notice-matches a[href^='#SG-'], .safety-note a[href^='#SG-'], .quality a[href^='#SG-'], .publication a[href^='#SG-'], a.item, a.notice-row, a.data-link, a.library-link, a.history-link, a.prepare";
let returnTo, resultTarget;
content.addEventListener("click", (event) => {
  const more = event.target.closest("#earlier a");
  if (
    more &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  )
    resultTarget = more.hash;
  const row = event.target.closest(returnLinks + ", .ticker-slides a");
  if (row && !event.metaKey && !event.ctrlKey && !event.shiftKey) {
    returnTo = {
      url: location.hash,
      id: row.getAttribute("href"),
      selector: row.closest(".ticker-slides")
        ? ".ticker-slides a"
        : row.matches(".notice-row")
          ? ".notice-row"
          : row.closest(".safety-note")
            ? ".safety-note a"
            : row.closest("#notice-matches")
              ? "#notice-matches a"
              : returnLinks,
      offset: row.closest(".data-scroll")?.scrollLeft,
      shown: Number(row.closest("[data-shown]")?.dataset.shown) || 0,
    };
    history.replaceState({ reader: returnTo }, "", location.href);
  }
});
function present(page, p, r) {
  cancelPreload();
  const revealResults = resultTarget === location.hash;
  resultTarget = null;
  if (history.state?.reader?.url === location.hash)
    returnTo = history.state.reader;
  const resume = returnTo?.url === location.hash ? returnTo.shown : 0;

  const section = r ? p.from || "register" : page;
  const current = section === "worklists"
    ? "contribute"
    : libraryPages.includes(section)
      ? "data"
      : section;
  for (const a of document.querySelectorAll("header nav a")) {
    if (a.hash.split("?")[0] === "#" + current)
      a.setAttribute("aria-current", page === current ? "page" : "true");
    else a.removeAttribute("aria-current");
  }
  if (libraryPages.includes(page)) {
    mountLibrary(content, page, {
      notes: payload.notes,
      records,
      release,
      p,
      pack,
      download,
      editions,
      editionChanges: payload.editionChanges,
      merges,
      requests,
    });
    if (page === "organisations" && p.id)
      document.title =
        content.querySelector("h1").textContent.trim() +
        " · Organisation history · SafeSG";
    else title(content.querySelector("h1").textContent);
  } else if (page === "impact") {
    title("Scope and impact");
    impactPage(content, records, p, pack, saveFile, { release, download, totals: payload.coverage });
  } else if (page === "archive") showArchive(p, resume);
  else if (r) showDetail(r, p);
  else if (Object.hasOwn(pages, page)) article(page, p);
  else if (["register", "patterns"].includes(page)) directory(page, p, resume);
  else {
    title("Page unavailable");
    content.innerHTML =
      '<article><h1>Page unavailable</h1><p>Search by organisation or incident ID.</p><form class="filter-row" id="find-record">' +
      searchBox("missing") +
      '<button>Search</button></form><a href="#register">Return to the register</a></article>';
    $("find-record").onsubmit = (e) => {
      e.preventDefault();
      go("register", { days: 0, q: $("missing").value });
    };
  }
  window.sgPaint?.();
  const correction = r ? contributionLink(r, p, pack) : "#contribute";
  document.querySelector("footer .correction").hidden = !!r;
  if (r) {
    for (const link of content.querySelectorAll(
      '.detail a[href^="#contribute"]',
    ))
      link.href = correction;
  }
  if (returnTo?.url === location.hash) {
    const previous = [...content.querySelectorAll(returnTo.selector)].find(
      (a) => a.getAttribute("href") === returnTo.id,
    );
    const scroller = previous?.closest(".data-scroll");
    const offset = returnTo.offset;
    returnTo = null;
    if (previous) {
      for (
        let parent = previous.closest("details");
        parent;
        parent = parent.parentElement?.closest("details")
      )
        parent.open = true;
      previous.focus({ preventScroll: true });
      previous.scrollIntoView({ block: "center" });
      // Scroll snapping can move a field when bringing its sticky row link into view.
      if (scroller) scroller.scrollLeft = offset ?? 0;
      return;
    }
  } else if (
    !r &&
    !libraryPages.includes(page) &&
    !(page === "contribute" && p.task)
  )
    returnTo = null;
  if (page === "register" && revealResults) {
    const first = content.querySelector("#rows a.item");
    if (first) {
      first.focus({ preventScroll: true });
      $("summary").scrollIntoView({ block: "start" });
      return;
    }
  }
  if (page === "register" && p.bin && !$("clear").hidden)
    $("summary").scrollIntoView({ block: "center" });
  else if (page === "register" && p.q?.trim())
    $("q").scrollIntoView({ block: "center" });
  else if (
    page === "impact" &&
    p.section === "geography" &&
    content.querySelector(".ip-geo")
  )
    content.querySelector(".ip-geo").scrollIntoView({ block: "start" });
  else if (page !== "impact" || !content.querySelector(".ip-results"))
    scrollTo(0, 0);
}
function directory(page, p, resume) {
  const patterns = page === "patterns";
  // Only compare like dates in Patterns. The Timeline also has the combined index.
  const modes = patterns ? names : Object.keys(dateViews);
  const initialMode = modes.includes(p.mode) ? p.mode : modes[0];
  const defaultPeriod = patterns ? 90 : fourWeeks;
  const requested =
    p.days === "1" ? 7 : p.days === "30" ? fourWeeks : Number(p.days);
  const ranges = patterns ? [90, 365, 0] : periods;
  const labels = patterns ? ["Weekly", "Monthly", "Yearly"] : periodsText;
  let period = ranges.includes(requested)
    ? requested
    : ["occurred", "pdpc"].includes(initialMode)
      ? 0
      : defaultPeriod;
  let sort = Object.hasOwn(orders, p.sort) ? p.sort : "newest";
  const bins = p.bin?.split("_");
  let bin =
    bins?.length === 2 &&
    bins.every(
      (d) => /^\d{4}-\d\d-\d\d$/.test(d) && Number.isFinite(Date.parse(d)),
    )
      ? bins
      : null;
  if (patterns) bin = null;
  let metric = intervals.some((_, i) => String(i) === p.interval)
    ? Number(p.interval)
    : initialMode === "pdpc"
      ? 3
      : 0;
  const dateOptions = patterns ? dateViews : {
    listed: "Date type",
    news: "Disclosure date",
    pdpc: "PDPC publication date",
    occurred: "Incident date",
  };
  const latest = patterns ? [] : recentEvents(records, recentDay());
  title(patterns ? "Patterns in the data" : "Singapore data breaches");
  const chartOpen = !!(bin || p.days || p.mode);
  const rangeButtons = `<div class="switch"><div class=seg role=group aria-label="${patterns ? "Group dates by" : "Date range"}">${ranges.map((h, i) => '<button class=period data-h="' + h + '">' + labels[i] + "</button>").join("")}</div></div>`;
  content.innerHTML = `${heading(records, end, latest, patterns, undefined, !!payload.compact, false)}
 ${patterns ? rangeButtons + '<div id="chart"></div>' : ""}
 <div class="tools filter-row">${patterns ? searchBox() : `<div class="search-field">${searchBox()}</div>
 <select id="range" aria-label="Date range">${periods.map((h,i) => `<option value="${h}">${periodsText[i]}</option>`).join("")}</select>`}
 <button id=filters aria-expanded="false" aria-controls="timeline-filters" aria-label="More filters">Filters</button>
 <div id=timeline-filters>
 <select id=basis aria-label="Date basis">${modes
   .map(
     (key) =>
       `<option value="${key}" ${key === initialMode ? "selected" : ""}>${dateOptions[key]}</option>`,
   )
   .join("")}</select>
 <select id=sector aria-label="Sector"><option value="">All sectors</option>${options(sectors, p.sector)}</select>
 <select id=state></select>
 <select id=field aria-label="Information"><option value="">All data types</option>${options(fields, p.field)}</select></div>${resetButton()}
 ${patterns ? "" : `<button class="timeline-heading" aria-controls="chart" aria-expanded="${chartOpen}" aria-label="Activity chart">Chart</button>${rangeButtons}`}
 </div>
 <div id="active-filters"></div>
 <div id="earlier" aria-live="polite" hidden></div>
 ${patterns ? "" : `<div id="chart" ${chartOpen ? "" : "hidden"}></div>`}
 <div id=summary class=split><span id=count aria-live=polite></span><button id=clear hidden></button>${
   patterns
     ? `<button type="button" id="chart-export" aria-label="Download chart data as CSV">ICON_Download01 Chart CSV</button>`
     : `<button type="button" class="compact-toggle" aria-pressed="false" title="Toggle compact view">Compact</button>
        <label class=sorter>Sort by <select id=sort aria-label="Sort by">${Object.entries(
         orders,
       )
         .map(
           ([k, v]) =>
             `<option value="${k}" ${sort === k ? "selected" : ""}>${v}</option>`,
         )
         .join("")}</select></label>`
 }</div>
 <div id=rows tabindex="-1"></div>
 ${patterns ? widerContext(location.protocol === "file:") + readingLinks(location.protocol === "file:") : payload.compact ? homeReading() : ""}`;
  const q = $("q"),
    basis = $("basis"),
    sector = $("sector"),
    state = $("state"),
    field = $("field"),
    rows = $("rows"),
    chart = $("chart");
  const intro = content.querySelector(".intro");
  const chips = $("active-filters");
  if (patterns) {
    intro.querySelector(".overview").insertAdjacentHTML("afterend",localFinding(records,release)+'<h2 class="sg-explore">Explore the Singapore register</h2>');
    intro.querySelector("h1").insertAdjacentHTML("afterend",'<p class="sg-deck">What became public in Singapore, what information was involved and when it happened.</p>');
    intro.append(intro.querySelector(".overview"),content.querySelector(".tools"),chips,$("earlier"));
  }
  if (!patterns) {
    ticker = bindTicker(content.querySelector(".recent-ticker"), records, release, location.protocol === "file:");
    const news = content.querySelector(".bulletin");
    if (news) bindFollowups(news, records, q);
  }
  q.value = p.q || "";
  const namesByKey = patterns ? null : nameIndex(records);
  let nameOnly = !patterns && p.org === "1" && !!q.value.trim();
  let restorePeriod = q.value.trim() ? defaultPeriod : null;
  if (!patterns) {
    basis.title = "By default, reports use the disclosure date or, when unavailable, the PDPC publication date.";
    const chartToggle = content.querySelector(".timeline-heading");
    chartToggle.onclick = () => {
      chart.hidden = !chart.hidden;
      chartToggle.setAttribute("aria-expanded", String(!chart.hidden));
    };
    $("range").onchange = () => setPeriod(Number($("range").value));
    bindSuggestions(q, namesByKey, (name) => {
      nameOnly = !!name;
      if (name) q.value = name;
      bin = null;
      filter();
      if (matchMedia("(pointer: coarse)").matches) q.blur();
    });
  }
  const toggle = (open) => {
    $("filters").setAttribute("aria-expanded", open);
    $("filters").parentNode.classList.toggle("expanded", open);
  };
  function setStatuses(value) {
    const pdpc = basis.value === "pdpc";
    state.setAttribute("aria-label", pdpc ? "Outcome" : "Status");
    state.innerHTML = `<option value="">${pdpc ? "All outcomes" : "All statuses"}</option>${options(pdpc ? outcomes : statuses, value)}`;
    const uncertain=state.querySelector('option[value="Reported"]');
    if(uncertain) uncertain.textContent="Some facts unconfirmed";
  }
  setStatuses(p.status);
  toggle(
    !!(initialMode !== modes[0] || sector.value || field.value || state.value),
  );
  $("filters").onclick = () =>
    toggle($("filters").getAttribute("aria-expanded") === "false");
  const filters = () => ({
    mode: basis.value,
    period,
    sector: sector.value,
    status: state.value,
    // Resolve whole names before splitting a query into independent words.
    q: namesByKey?.get(compactName(q.value)) ?? q.value,
    nameOnly,
    field: field.value,
  });
  const params = () => ({
    mode: basis.value,
    days: period,
    sort: sort === "newest" ? null : sort,
    sector: sector.value,
    status: state.value,
    q: q.value,
    org: nameOnly ? "1" : null,
    field: field.value,
    bin: bin?.join("_"),
    interval: patterns ? String(metric) : null,
    breakdown: patterns && rows.querySelector(".pattern-more")?.open ? "1" : null,
  });
  function sync() {
    content.querySelectorAll('.ticker-slides a[href^="#"]').forEach((link) => {
      link.href = pack(link.hash.slice(1).split("?")[0], params());
    });
    const url = pack(page, params());
    if (location.hash !== url) history.replaceState(null, "", url);
    document.querySelector('header nav a[href^="#register"]').href = pack(
      "register",
      params(),
    );
    document.querySelector('header nav a[href^="#patterns"]').href = pack(
      "patterns",
      {
        ...params(),
        mode: basis.value === "listed" ? "news" : basis.value,
        org: null,
        days: period,
        bin: null,
      },
    );
  }
  function filter() {
    cancelPreload();
    const initial = resume;
    resume = 0;
    const mode = basis.value,
      listed = mode === "listed",
      pdpc = mode === "pdpc",
      occurred = mode === "occurred";
    const plain =
      !patterns &&
      listed &&
      period === defaultPeriod &&
      sort === "newest" &&
      !bin &&
      !sector.value &&
      !state.value &&
      !field.value &&
      !q.value.trim();
    ticker?.filter(!plain);
    if (patterns) {
      const feature = content.querySelector(".sg-finding");
      if (feature) feature.hidden = !!(q.value.trim() || sector.value || state.value || field.value || mode !== "news");
      const cohort = sector.value ? records.filter(row => row.sector === sector.value) : records;
      const total = cohort.filter((row) => dayOf(row, mode)).length;
      const label = pdpc
        ? "a PDPC publication date"
        : occurred
          ? "a known incident date"
          : "a public disclosure date";
      intro.querySelector(".overview").innerHTML =
        total +
        " of " +
        cohort.length +
        (sector.value ? " " + esc(sector.value) : "") + " incidents have " +
        label +
        '. <a href="#method">How we count</a>';
    }
    chips.replaceChildren();
    for (const select of [basis, sector, state, field]) {
      if (!select.selectedIndex) continue;
      const remove = document.createElement("button");
      remove.textContent = select.selectedOptions[0].textContent + " ×";
      remove.setAttribute(
        "aria-label",
        "Remove " + select.selectedOptions[0].textContent,
      );
      remove.onclick = () => {
        select.selectedIndex = 0;
        select.dispatchEvent(new Event(select === basis ? "change" : "input"));
        ($("filters").offsetWidth ? $("filters") : select).focus({ preventScroll: true });
      };
      chips.append(remove);
    }
    const n = chips.childElementCount;
    if (nameOnly) {
      const chip = document.createElement("button");
      chip.textContent = "Exact name ×";
      chip.setAttribute("aria-label", "Remove exact name filter");
      chip.onclick = () => {
        nameOnly = false;
        filter();
        q.focus();
      };
      chips.prepend(chip);
    }
    if (!patterns && chips.childElementCount > 1) {
      const clear = document.createElement("button");
      clear.textContent = "Clear all";
      clear.onclick = () => {
        basis.value = modes[0];
        sector.value = field.value = "";
        nameOnly = false;
        setStatuses("");
        bin = null;
        filter();
        ($("filters").offsetWidth ? $("filters") : basis).focus({ preventScroll: true });
      };
      chips.append(clear);
    }
    if (!patterns) $("range").value = String(period);
    $("filters").dataset.active = n || "";
    $("filters").setAttribute(
      "aria-label",
      n ? "More filters, " + n + " active" : "More filters",
    );
    sync();
    document
      .querySelectorAll(".period")
      .forEach((b) => b.setAttribute("aria-pressed", +b.dataset.h === period));
    const list = select(records, through, filters()),
      visible = bin ? select(records, through, { ...filters(), bin }) : list;
    const earlier = $("earlier");
    const outside =
      q.value.trim().length > 1 && (period || bin)
        ? select(records, through, { ...filters(), period: 0 }).filter(
            (r) => !visible.includes(r),
          )
        : [];
    const alternatives = names.filter((m) => m !== mode);
    const more =
      !listed && q.value.trim().length > 1
        ? alternatives
            .map((other) => ({
              other,
              count: select(records, through, {
                ...filters(),
                mode: other,
                status: "",
                period: 0,
              }).filter((r) => !dayOf(r, mode)).length,
            }))
            .filter((hit) => hit.count)
        : [];
    earlier.hidden = !outside.length && !more.length;
    earlier.innerHTML = outside.length
      ? `<a href="${esc(pack(page, { ...params(), days: 0, bin: null }))}">Search all dates · ${outside.length + visible.length} ${outside.length + visible.length === 1 ? "match" : "matches"} →</a>`
      : "";
    for (const { other, count } of more) {
      const moreURL = pack(page, {
        ...params(),
        mode: other,
        status: null,
        bin: null,
        days: 0,
        interval: null,
      });
      earlier.insertAdjacentHTML(
        "beforeend",
        `<a class="other" href="${esc(moreURL)}">${count} ${count === 1 ? "match" : "matches"} with no ${dateLabels[mode]} date · ${dateViews[other]} →</a>`,
      );
    }
    $("count").textContent =
      countLabel(visible.length, mode === "news" ? "disclosure" : "incident") +
      (pdpc
        ? " · " + countLabel(publications(visible), "PDPC publication")
        : occurred
          ? " by incident date"
          : bin
            ? ""
            : period
              ? " in " + periodsText[periods.indexOf(period)]
              : " · all dates");
    $("clear").hidden = !bin;
    if (bin) $("clear").textContent = dateLabel(...bin) + " ×";
    $("clear").onclick = () => {
      const selected = chart.querySelector('.day[aria-pressed="true"]')?.dataset
        .i;
      bin = null;
      filter();
      const target = chart.hidden
        ? content.querySelector(".timeline-heading")
        : chart.querySelector('.day[data-i="' + selected + '"]');
      target?.focus({ preventScroll: true });
    };
    if (patterns) {
      $("chart-export").disabled = !list.length;
      $("chart-export").onclick = () =>
        download(
          "safesg-" +
            release.version +
            "-" +
            mode +
            "-" +
            (period || "all") +
            ".csv",
          chartCSV(records, release, filters()),
        );
    }
    const days = buckets(list, through, mode, period);
    chart.innerHTML = timelineChart(days, { through, mode, period, bin, patterns });
    if (patterns) chart.insertAdjacentHTML("beforeend",
      `<p class="chart-source">Source · <a href="${origin}releases/${release.version}/incidents.csv">SafeSG ${release.version}</a>. ${period === 90 ? "Weeks start on Monday. " : ""}First and last ${period === 90 ? "weeks" : period ? "months" : "years"} may be partial.</p>`);
    chart.querySelectorAll(".day").forEach((b) => {
      b.onclick = () => {
        const { from, to } = days[b.dataset.i];
        bin = bin?.[0] === from ? null : [from, to];
        if (patterns) go("register", params());
        else {
          filter();
          chart
            .querySelector(`.plot [data-i="${b.dataset.i}"]`)
            .focus({ preventScroll: true });
        }
      };
    });
    bindChartNavigation(chart);
    if (!q.value && !bin && chart.offsetHeight)
      move(".bar", { transform: ["scaleY(0)", "scaleY(1)"] }, 320);
    const expanded = rows.querySelector(".pattern-more")?.open;
    rows.innerHTML = "";
    rows.dataset.total = visible.length;
    rows.dataset.shown = "0";
    // Only newest-first is a prefix of the wider list. Never silently
    // extend a selected chart bar or mix differently sorted results.
    const canExtend =
      !patterns &&
      !bin &&
      period &&
      sort === "newest" &&
      (outside.length ||
        select(records, through, { ...filters(), period: 0 }).length >
          visible.length);
    function seeOlder() {
      period = 0;
      resume = visible.length + batchSize;
      filter();
      const first = rows.querySelectorAll("a.item")[visible.length];
      first?.focus({ preventScroll: true });
      first?.scrollIntoView({ block: "center" });
    }
    if (!visible.length && (!canExtend || outside.length)) {
      rows.innerHTML =
        outside.length || more.length
          ? ""
          : `<div class="empty-results"><h2>No matching incidents${q.value.trim() ? " for “" + esc(q.value.trim()) + "”" : ""}</h2>
          <p>Try another spelling or change the filters. SafeSG covers publicly documented incidents. A missing result doesn’t mean a breach never happened.</p>
          <button class="clear-empty">${q.value.trim() ? "Clear search" : "Reset filters"}</button> <a href="#contribute">Share a public source</a></div>`;
      const empty = rows.querySelector(".clear-empty");
      if (empty)
        empty.onclick = () => {
          if (q.value.trim()) {
            q.value = "";
            q.dispatchEvent(new Event("input"));
          } else $("reset").click();
          q.focus();
        };
      return;
    }
    if (patterns) {
      const breakdown = document.createElement("details");
      breakdown.open = expanded ?? (p.breakdown === "1");
      // A queued toggle can arrive after a chart click has changed the route.
      breakdown.ontoggle = () => {
        if (breakdown.isConnected && parsed()[0] === page) sync();
      };
      breakdown.className = "pattern-more";
      breakdown.innerHTML = "<summary>Explore timing, effects, sectors and data types</summary>";
      rows.append(breakdown);
      const detailLink = (id) => pack(id, { ...params(), breakdown: "1", from: "patterns" });
      breakdown.append(
        timingSection(list, metric, detailLink, (value) => {
          metric = value;
          sync();
        }),
        effectSection(list, detailLink, mode),
      );
      for (const [key, heading] of [
        ["sector", "By sector"],
        ["information", "Information mentioned"],
      ]) {
        const groups = countBy(list, key);
        const section = document.createElement("section");
        section.innerHTML = "<h2>" + heading + "</h2>";
        for (const [name, n] of groups) {
          const b = document.createElement("a");
          b.className = "sectorbar";
          b.href = pack("register", {
            ...params(),
            [key === "sector" ? "sector" : "field"]: name,
          });
          b.innerHTML =
            "<span>" +
            esc(name) +
            '</span><i style="width:' +
            (n / groups[0][1]) * 100 +
            '%"></i><b>' +
            n +
            "</b>ICON_ArrowUpRight";
          section.append(b);
        }
        if (!groups.length)
          section.insertAdjacentHTML(
            "beforeend",
            "<p>No data types identified.</p>",
          );
        breakdown.append(section);
      }
      return;
    }
    if (!visible.length)
      rows.innerHTML = "<p>No matching incidents in this period.</p>";
    const ordered = orderRows(visible, mode, sort);
    const byMonth = ["newest", "oldest"].includes(sort);
    let last, section;
    batches(
      rows,
      ordered,
      (r) => {
        const d = dayOf(r, mode),
          month = d.slice(0, 7);
        const group = byMonth
          ? month
          : sort === "largest"
            ? r.profile.scale.people
              ? "Reported headcounts"
              : "Headcount unknown"
            : orders[sort];
        if (last !== group) {
          section = document.createElement("section");
          last = group;
          const heading = byMonth
            ? new Date(month + "-01T00:00:00Z").toLocaleDateString("en-GB", {
                month: "long",
                year: "numeric",
                timeZone: "UTC",
              })
            : group;
          const size = byMonth
            ? visible.filter((x) => dayOf(x, mode).startsWith(month)).length
            : sort === "largest"
              ? visible.filter(
                  (x) => !!x.profile.scale.people === !!r.profile.scale.people,
                ).length
              : visible.length;
          section.innerHTML = `<h2 class=week>${esc(heading)} <span>${countLabel(size, "incident")}</span></h2>`;
        }
        const link = document.createElement("a");
        link.className = "item";
        // A filtered list keeps its context on return. The default timeline goes
        // to the same permalink readers find in the sitemap.
        link.href =
          payload.compact && plain ? incidentPath(r) : pack(r.id, params());
        link.innerHTML = story(r, { mode, sort, period });
        if (q.value.trim())
          link
            .querySelector(".story-head")
            .insertAdjacentHTML("beforebegin", relatedMatch(r, q.value));
        return { parent: section, node: link, target: link };
      },
      initial,
      { automatic: true, older: canExtend ? seeOlder : null },
    );
    if (plain && ordered.length >= 3) {
      const after = rows.querySelectorAll("a.item")[discoveryPosition(ordered,recentDay()) - 1];
      after?.insertAdjacentHTML("afterend", exploreRegister(records, through, !payload.compact));
    }
    move(rows, { opacity: [0.55, 1] }, 140);
  }
  if ($("sort"))
    $("sort").onchange = () => {
      sort = $("sort").value;
      filter();
    };
  for (const el of [q, sector, field, state])
    el.oninput = () => {
      if (!patterns && el === q) {
        nameOnly = false;
        // Widen once per search. A reader can still narrow the dates afterwards.
        if (q.value.trim() && restorePeriod === null) {
          restorePeriod = period;
          period = 0;
        } else if (!q.value.trim() && restorePeriod !== null) {
          period = restorePeriod;
          restorePeriod = null;
        }
      }
      bin = null;
      filter();
    };
  function setPeriod(value) {
    period = value;
    bin = null;
    filter();
  }
  content.querySelectorAll(".period").forEach((b) => {
    b.onclick = () => setPeriod(+b.dataset.h);
  });
  basis.onchange = () => {
    setStatuses(state.value);
    bin = null;
    metric = basis.value === "pdpc" ? 3 : 0;
    filter();
  };
  $("reset").onclick = () => {
    basis.value = modes[0];
    setStatuses("");
    toggle(false);
    sort = "newest";
    if ($("sort")) $("sort").value = sort;
    nameOnly = false;
    restorePeriod = null;
    q.value = sector.value = state.value = field.value = "";
    period = defaultPeriod;
    metric = 0;
    bin = null;
    filter();
  };
  filter();
}
// Keep the previous view usable during navigation, including a failed request.
const notice = document.createElement("div");
notice.className = "load-message";
notice.setAttribute("role", "status");
notice.hidden = true;
document.body.append(notice);
let task,
  focusChecks = false;
document.querySelector("footer").addEventListener("click", (event) => {
  const link = event.target.closest("a");
  if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
    return;
  focusChecks = link.classList.contains("scan-result");
  if (link.hash && link.hash === location.hash) {
    if (!focusChecks) window.scrollTo(0, 0);
    focusPage();
  }
});
function focusPage() {
  const el =
    (focusChecks && $("health")?.querySelector("summary")) ||
    content.querySelector("h1");
  focusChecks = false;
  if (!el) return;
  if (el.tagName === "H1") el.tabIndex = -1;
  el.focus({ preventScroll: true });
  if (el.tagName === "SUMMARY") el.scrollIntoView({ block: "center" });
}
const fullPages = new Set([
  "data",
  "notices",
  "impact",
  "sources",
  "research",
  "archive",
  "worklists",
  "organisations",
  "contribute",
]);
function resetLoad() {
  task?.abort();
  task = null;
  notice.hidden = true;
  content.removeAttribute("aria-busy");
}
async function render(event) {
  resetLoad();
  ticker?.dispose();
  ticker = null;
  content.classList.remove("show-followups");
  let [page, p] = parsed();
  const merged = merges.find((m) => m.id === page);
  if (merged) {
    page = merged.into;
    history.replaceState(null, "", pack(page, p));
  }
  const expected = location.hash;
  let row = store.byId.get(page);
  if (payload.compact && (row || fullPages.has(page))) {
    const controller = new AbortController();
    task = controller;
    const delay = setTimeout(() => {
      notice.textContent = row ? "Loading incident…" : "Loading the archive…";
      notice.hidden = false;
    }, 180);
    const timeout = setTimeout(() => controller.abort(), 9000);
    content.setAttribute("aria-busy", "true");
    try {
      if (row) {
        [row] = await Promise.all([store.record(page, controller.signal),store.context(controller.signal)]);
      }
      else {
        const [all, publications] = await Promise.all([
          store.complete(controller.signal),
          page === "archive" ? store.archive(controller.signal) : null,
          page === "organisations" && p.id ? store.context(controller.signal) : null,
        ]);
        if (task !== controller || location.hash !== expected) return;
        records = all;
        if (publications) archive = publications;
      }
      if (controller.signal.aborted) throw Error("Request timed out");
    } catch {
      if (task !== controller || location.hash !== expected) return;
      resetLoad();
      notice.innerHTML = `<span>${row ? "Incident details" : "Archive"} unavailable.</span> <button type="button">Retry</button> <a href="${row ? incidentPath(row) : "/read"}">Open static copy</a> <button type="button" aria-label="Dismiss">×</button>`;
      notice.querySelector("button").onclick = () => render(true);
      notice.lastElementChild.onclick = () => {
        const previous = returnTo?.id === location.hash ? returnTo.url : null;
        location.hash = previous || "#register";
        resetLoad();
      };
      notice.hidden = false;
      return;
    } finally {
      clearTimeout(delay);
      clearTimeout(timeout);
    }
    if (task !== controller || location.hash !== expected) return;
    resetLoad();
  }
  const starter = $("starter");
  try {
    present(page, p, row);
    if (event && !content.contains(document.activeElement)) focusPage();
  } catch (error) {
    if (starter) content.replaceChildren(starter);
    notice.innerHTML =
      `<span>View unavailable.</span> <a href="${payload.compact ? "/read" : "read.html"}">Browse the static register</a>`;
    notice.hidden = false;
    throw error;
  }
}
content.addEventListener("input", resetLoad, true);
window.onhashchange = render;
// Let the deferred reader observe the first interactive timeline replacement.
// The static timeline stays visible until the controls can be styled in one paint.
if (
  document.readyState === "loading" &&
  document.querySelector("#starter .timeline-heading")
)
  document.addEventListener("DOMContentLoaded", () => render(), { once: true });
else render();

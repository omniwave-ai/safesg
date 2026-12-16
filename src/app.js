import { catalogue } from "./catalogue.js";
import { batches, cancelPreload } from "./batches.js";
import { heading } from "./heading.js";
import { mountLibrary, libraryPages } from "./library.js";
import { workTypes } from "./public-data.js";
import { mountExplorer } from "./explorer.js";
import { noticesPage, noticeData, reviews } from "./notices.js";
import {
  brand,
  searchBox,
  resetButton,
  caption,
  orders,
  highlights,
  orderRows,
  activity,
  rankedCount,
} from "./reading.js";
import { populationText } from "./geography.js";
import { impactPage, methodology } from "./impact-view.js";
import { healthHTML, timingSection, effectSection } from "./insights.js";
import { scanWarning } from "./scanner.js";
import { intervals } from "./claims.js";
import { animate } from "motion/mini";
import {
  searchRecords,
  dayOf,
  yearlyCoverage,
  fourWeeks,
  shift,
  format,
  monday,
  impact,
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
import { detail } from "./detail.js";
const $ = (id) => document.getElementById(id);
const payload = JSON.parse($("payload").textContent);
const { release, merges, schema, requests, health, rss, checksums, editions } =
  payload;
let { records, archive } = payload;
const store = catalogue(payload);
const { through } = release,
  content = $("content"),
  end = format(through);
const followups = highlights(records, through);
const latest = followups.filter((u) => u.date === followups[0].date);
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
  pdpc: "PDPC dates",
  occurred: "Incident dates",
};
const dateLabels = {
  listed: "listing",
  news: "disclosure",
  occurred: "incident",
  pdpc: "publication",
};
const annual = yearlyCoverage(records, through);
function coverageTable() {
  const link = (row, mode) => {
    const y = row.year,
      n = row[mode];
    if (!n) return "0";
    const to = y === through.slice(0, 4) ? through : y + "-12-31";
    const url = pack("register", { mode, days: 0, bin: y + "-01-01_" + to });
    return `<a href="${esc(url)}" data-coverage="${y}" data-mode="${mode}" aria-label="${y}, ${n} by ${dateLabels[mode]} date">${n}</a>`;
  };
  return `<details class="history-coverage"><summary>Coverage by year</summary>
  <p>Across the full register, ${all("occurred").length} of ${records.length} records have an incident date and ${all("news").length} have a public disclosure date. A record can appear in different years. Choose a count to see those records.</p>
  <table class="history-grid"><thead><tr><th scope="col">Year</th><th scope="col">Disclosed</th><th scope="col">Occurred</th><th scope="col">PDPC</th><th scope="col">Disclosure known</th></tr></thead>
  <tbody>${annual.map((r) => `<tr><th scope="row">${r.year}</th>${names.map((mode) => `<td>${link(r, mode)}</td>`).join("")}<td>${r.pdpc ? `<span class="known" style="--share:${(100 * r.dated) / r.pdpc}%">${r.dated} of ${r.pdpc}</span>` : "–"}</td></tr>`).join("")}</tbody></table>
  <p>The last column counts records published by the PDPC that year with a known public disclosure date in any year. This measures gaps in SafeSG. The total number of incidents in Singapore is unknown.</p></details>`;
}
const periods = [7, fourWeeks, 90, 365, 0],
  periodsText = ["7 days", "4 weeks", "90 days", "365 days", "All"];
const statuses = ["Confirmed", "Reported"];
const outcomes = [
  "Voluntary undertaking",
  "Financial penalty",
  "Warning",
  "Directions",
];
const all = (mode) => select(records, through, { mode });
const number = (n, unit) => n + " " + unit + (n === 1 ? "" : "s");
const move = (el, frames, duration = 0.22) => {
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
    animate(el, frames, { duration, ease: [0.22, 1, 0.36, 1] });
};
const pack = (page, obj = {}) => {
  const params = new URLSearchParams(
    Object.entries(obj).filter(
      ([k, v]) => v !== null && v !== undefined && v !== "",
    ),
  );
  return "#" + page + (params.size ? "?" + params : "");
};
const dateLabel = (a, b) =>
  a === b
    ? format(a)
    : format(a, a.slice(0, 4) !== b.slice(0, 4)) + " – " + format(b);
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
  document.title = t + " · SafeSG";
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
        .sort((a, b) => b.published.localeCompare(a.published)),
    }))
    .filter((row) => row.sources.length)
    .sort(
      (a, b) =>
        b.sources[0].published.localeCompare(a.sources[0].published) ||
        a.id.localeCompare(b.id),
    );
}
const pages = {
  get notices() {
    return noticesPage(records, through);
  },
  method: methodology,
  get sources() {
    const urls = new Map(
      records.flatMap((r) => r.sources.map((s) => [s.url, s.publisher])),
    );
    const sourceCounts = countBy(
      [...urls.values()].map((publisher) => ({ publisher })),
      "publisher",
    );

    return `<h1>Sources &amp; coverage</h1><p>Each incident appears once, by public disclosure date when known or by PDPC publication date otherwise. Either date can be much later than the breach.</p>
 <h2>How we count</h2><p>Of ${records.length} incidents, ${all("news").length} have a verified public disclosure date. The other ${records.length - all("news").length} use the date the PDPC published its findings. Only ${all("occurred").length} have a documented incident date.</p>
 <p>This register covers selected public reports through ${end}${release.updates_through && release.updates_through > through ? ", with follow-ups through " + format(release.updates_through) : ""}. Some incidents never become public. The total number in Singapore is unknown.</p>
 <div id=health></div><h2>Where the evidence comes from</h2><p>We link to ${urls.size} original documents, including company notices, public filings, government statements, <a href="https://www.pdpc.gov.sg/organisations/regulations-decisions/enforcement-decisions">PDPC decisions</a> and independent reporting. Open a publisher to see its sources.</p>
 <details class="explain"><summary>How we check sources and outages</summary><p>The scanner reads publishers directly, including <a href="https://www.channelnewsasia.com/rss">CNA</a>, <a href="https://www.straitstimes.com/singapore">The Straits Times</a>, <a href="https://mothership.sg/">Mothership</a> and <a href="https://mustsharenews.com/">MS News</a>. Codex highlights passages for editorial review. Editors decide which changes appear in each edition.</p><p>Service monitors help us spot outages. An outage alone cannot establish a data breach. We keep outage observations separate from incident counts.</p><p>Each footer bar represents one source check. Scanner online means the latest scan completed successfully within eight hours. The archive and downloads keep the scan recorded with each edition.</p></details>
 <div class="sourceList">${sourceCounts
   .map(
     ([p, n]) =>
       `<details data-publisher="${esc(p)}"><summary>${esc(p)} <span>${n}</span></summary></details>`,
   )
   .join("")}</div>
 <h2>What is missing?</h2><p>Public reporting can be delayed or incomplete. An empty day means we found no entries in this selection. Some <a href="#archive">PDPC publications</a> have no linked incident. <a href="#contribute">Help fill the gaps →</a></p>`;
  },
  get data() {
    return `<h2>All files</h2><p>All ${number(records.length, "incident")} through ${end} · Edition ${release.version}. Filters above only affect the table download.</p>
 <div class=downloads>${["incidents.json", "incidents.csv", "disclosures.xml", "schema.json", "manifest.json", "publications.json", "evidence.csv", "health.json", "revisions.csv", "intervals.csv", "impact.csv", "geography.csv", "notices.json"].map((f, i) => `<button data-file="${f}">ICON_Download01 ${["Full JSON", "CSV", "RSS snapshot", "JSON Schema", "Checksums", "PDPC index", "Evidence CSV", "Collection history", "Revision log", "Intervals CSV", "Impact CSV", "Geography CSV", "Notice reviews"][i]}</button>`).join("")}</div>
 <details class="explain"><summary>How to use the files and CSVs</summary>
 <p>The table CSV includes all matching rows, selected columns, stable IDs and relevant date and population details. Full downloads include one row per incident. A blank means unknown.</p>
 <p>Use stable IDs to join versions. For merged records, follow the <code>into</code> ID under <code>merges</code>. The revision log tracks selected changes since edition 2026-12-14.4.</p>
 <p>${all("news").length} incidents have public disclosure dates. The RSS feed covers these only. ${all("pdpc").length} incidents use ${publications(records)} principal PDPC publications. Join by publication URL to the <a href="#archive">PDPC publication index</a>. Group by principal URL to count shared decisions. Some later outcomes appear only in updates.</p>
 <p>Times are in Singapore time. Dates alone imply no specific time. The intervals CSV links both dates to evidence. The evidence CSV links each claim to a publication, which may be later than the event. The notice file combines <a href="#notices">reviewed notices</a> and precautions.</p>
 <p>The geography CSV keeps groups, units and estimates separate. A Singapore service may include overseas users. Never add subsets to totals or combine counts of people with accounts, bookings or records. <a href="#method">Read the assessment rules →</a></p></details>
 <details class="explain"><summary>Licences and attribution</summary><p>Original SafeSG data and documentation are available under <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. Credit SafeSG, link to the edition and licence, and indicate changes. <a href="https://github.com/omniwave-ai/safesg">Original code</a> uses the MIT licence. Third-party material, including marks and linked publications, stays with its owners.</p></details>`;
  },
  about: `<h1>About SafeSG</h1><p>SafeSG is an independent, open register of reported data breaches affecting Singapore. Look up a service, read what changed and find practical steps you can take.</p>
 <h2>What belongs here?</h2><p>We include confirmed or credibly reported incidents involving people in Singapore, a local service or a Singapore organisation. We link to the <a href="#sources">original evidence</a> and welcome <a href="#contribute">corrections</a>.</p>
 <h2>How SafeSG works</h2><p><a href="https://verisframework.org/veris-overview.html">VERIS</a> and its <a href="https://github.com/vz-risk/VCDB">Community Database</a> inspired how we describe incidents and review contributions. SafeSG uses its own Singapore-focused format. <a href="#method">Read our methodology →</a></p>
 <p>01 Digital supports SafeSG. We have no government affiliation. <a href="https://github.com/omniwave-ai/safesg">Explore the open-source project →</a></p>
 <p>${payload.compact ? '<a href="offline.html" download>Download the offline edition</a> · <a href="THIRD-PARTY.txt">Credits</a>' : ""}</p>`,
  get contribute() {
    return `<h1>Help improve SafeSG</h1><p><a href="#worklists">Browse contributor tasks →</a></p><p>Start with a public link. An earlier announcement, a better estimate or a correction can improve an existing entry.</p><h2>Prepare a contribution</h2><p>Download a local template for a missing incident or correction. The file stays on your device. <a href="https://github.com/omniwave-ai/safesg/issues/new?template=evidence.yml">Suggest a correction on GitHub →</a> GitHub submissions are public.</p><button id=suggest>ICON_Download01 Download suggestion template</button><h2>What to include</h2><p>Give the organisation, when it was made public, its connection to Singapore, the source URL and the claim it supports. For corrections include the existing SG identifier. Do not submit leaked files, exposed details, login credentials or private correspondence.</p>
 <h2>Who was affected in Singapore?</h2>
 <p>Look for a notice that names the service, countries or people involved. A Singapore office alone tells us little about its customers. <a href="#impact?pick=gUnlocated&amp;sort=largest">See the largest groups without a location breakdown →</a></p>
 <details id="second-source"><summary>Find a second source for the largest groups</summary>
 <p>These incidents have a headcount and one cited source. Look for company notices, filings or reporting from the time. Check the date and the group being counted. An incident can involve lost access without evidence that data was stolen.</p>
 <ol>${records
   .filter((r) => r.sources.length === 1 && r.profile.scale.people)
   .sort(
     (a, b) =>
       b.profile.scale.people - a.profile.scale.people ||
       a.id.localeCompare(b.id),
   )
   .slice(0, 10)
   .map(
     (r) =>
       `<li><a href="#${r.id}">${esc(r.organisation)}</a> · ${esc(populationText(r, true))} · ${esc(r.profile.exposure)}</li>`,
   )
   .join("")}</ol></details>
 <h2>Find an original notice</h2><p>We have reporting on these ${requests.length} incidents. We are looking for a public statement from the organisation or an authority. Check the name, service and dates against the existing report. A private customer email should stay private.</p>
 <ol id="notice-requests">${all("news")
   .filter((r) => requests.includes(r.id))
   .map(
     (r) =>
       `<li><a href="#${r.id}">${esc(r.organisation)}</a> · ${format(r.disclosed.slice(0, 10))}</li>`,
   )
   .join("")}</ol>
 <h2>Trace an earlier disclosure</h2><p>For ${all("pdpc").filter((r) => !r.disclosed).length} incidents we have a regulatory publication but no verified public disclosure date. The PDPC may have published its decision years later. Look for a dated notice or original report from the time.</p>
 <details><summary>Browse incidents by PDPC publication date</summary><ol>${all(
   "pdpc",
 )
   .filter((r) => !r.disclosed)
   .map(
     (r) =>
       `<li><a href="#${r.id}">${esc(r.organisation)}</a> · ${format(r.regulatory.published)} · ${r.id}</li>`,
   )
   .join("")}</ol></details>
 <p>The <a href="#archive?state=unlinked">PDPC index</a> also lists publications with no linked incident. Some concern other obligations or contain too little evidence to establish exposure.</p>`;
  },
};
const files = {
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
  link.href = store.base + name;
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
window.addEventListener("safesg-scan", () => {
  renderCoverage();
  content.querySelector(".scan-warning")?.replaceWith(...warningNodes());
});
function warningNodes() {
  const tmpl = document.createElement("template");
  tmpl.innerHTML = scanWarning(window.safeSGScan ?? health);
  return tmpl.content.childNodes;
}
function article(page, p) {
  content.innerHTML =
    (page === "data"
      ? '<section id="explorer"></section><article class="resources">'
      : "<article><div class=k>SafeSG · Research edition</div>") +
    pages[page] +
    "</article>";
  if (page === "notices") {
    const finder = $("notice-finder"),
      results = $("notice-matches");
    finder.oninput = () => {
      const q = finder.value.trim();
      results.replaceChildren();
      if (!q) return;
      const list = all("listed").filter(searchRecords(q));
      results.innerHTML =
        list
          .slice(0, 5)
          .map(
            (r) =>
              `<a href="#${r.id}?from=notices">${brand(r)}<span>${esc(r.organisation)} · ${format(dayOf(r, "listed"))}<small>${esc(caption(r))}</small></span></a>`,
          )
          .join("") +
        (list.length > 5
          ? `<a href="${esc(pack("register", { days: 0, q }))}">All ${list.length} matches →</a>`
          : list.length
            ? ""
            : "<p>No published matches. Try another name or ID.</p>");
    };
  }
  if (page === "data")
    mountExplorer($("explorer"), { records, release, p, pack, download });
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
                    (s.date_basis ? "Updated " : "") +
                    '<time datetime="' +
                    s.published +
                    '">' +
                    format(s.published) +
                    "</time> ↗</a>",
                )
                .join(" · ")}</p>`,
          )
          .join(""),
      );
    };
  }
  renderCoverage();
  const target = records.find((r) => r.id === p.id);
  const task =
    target && Object.hasOwn(workTypes, p.task) ? workTypes[p.task] : null;
  if (task && $("suggest")) {
    const back = pack("worklists", {
      q: p.q,
      task: p.task === "notice" ? null : p.task,
      page: p.page,
    });
    $("suggest").insertAdjacentHTML(
      "beforebegin",
      `<p class=task-help><a href="${esc(back)}">← Back to tasks</a> · ${esc(task.title)}<br>${esc(task.guide)}</p>`,
    );
  }
  if (target && $("suggest")) {
    $("suggest").textContent = "Download correction for " + target.id;
    $("suggest").insertAdjacentHTML(
      "beforebegin",
      `<p>Correcting <a href="#${target.id}">${esc(target.organisation)} · ${target.id}</a></p>`,
    );
  }
  title(content.querySelector("h1").textContent);
  content
    .querySelectorAll("[data-file]")
    .forEach((b) => (b.onclick = () => saveFile(b.dataset.file)));
  if ($("suggest"))
    $("suggest").onclick = () =>
      download(
        target ? target.id + "-correction.json" : "suggestion.json",
        json({
          id: target?.id || "",
          organisation: target?.organisation || "",
          field: task?.field || "",
          evidence_supports: "",
          public_source_url: "",
          date: "",
          singapore_connection: "",
          suggested_change: "",
        }),
      );
}
function showDetail(r, p) {
  const fromList = ["worklists", "organisations"].includes(p.from);
  const back =
    returnTo?.url.startsWith("#archive") && returnTo.id === location.hash
      ? returnTo.url
      : fromList
        ? pack(p.from, {
            q: p.q,
            task: p.task,
            group: p.group,
            page: p.page,
            id: p.org,
          })
        : p.from === "data"
          ? pack("data", { ...p, from: null })
          : p.from === "notices"
            ? "#notices"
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
  content.innerHTML = `<article class=detail><a class=return href="${esc(back)}">← Back to ${back.startsWith("#archive") ? "PDPC index" : fromList ? (p.from === "worklists" ? "tasks" : "organisation history") : p.from === "data" ? "open data" : p.from === "notices" ? "notices" : p.from === "impact" ? "impact" : p.from === "patterns" ? "patterns" : "timeline"}</a>${detail(r)}${others.map((x) => `<p>Same PDPC decision · <a href="#${x.id}">${esc(x.title)} →</a></p>`).join("")}
 <div class=downloads><button id=single>ICON_Download01 Download record</button><a href="#contribute?id=${r.id}">Suggest a correction</a></div><p class=note>Register through ${end} · <a href="#sources">How we count</a></p></article>`;
  $("single").onclick = () => download(r.id + ".json", json(r));
  title(r.organisation);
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
  content.innerHTML = `<section class="intro"><div class=k><a href="#register?mode=pdpc">← Timeline by PDPC date</a><span>Source index</span></div>
  <h1>PDPC publication index</h1>
  <p>Browse ${archive.length} selected decisions and undertakings from Singapore’s Personal Data Protection Commission. Some address compliance issues without establishing a data breach.</p>
  <div class="byline">${linked.size} publications linked to incidents <a href="#data">Download data ↗</a></div></section>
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
        return `<button class=day aria-label="${years[i]}, ${n} publications, ${m} linked" aria-pressed="${year === years[i]}" data-year="${years[i]}" ${!n && year !== years[i] ? "disabled" : ""}><i class=bar style="height:${(100 * n) / max}%;background:linear-gradient(to top,#3167dc ${pct}%,#afcaff ${pct}%)">${n ? "<b>" + n + "</b>" : ""}</i><span>${years[i]}</span></button>`;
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
      number(visible.length, "publication") +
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
        node.innerHTML = `<time datetime="${x.published}">${format(x.published)}</time><div><a href="${esc(x.url)}" target="_blank" rel="noreferrer">${esc(x.subject)} ↗</a><small>${x.type}</small></div><div>${ids.length ? ids.map((id) => '<a href="#' + id + '">' + id + " →</a>").join(" ") : "No incident linked"}</div>`;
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
  ".publication a[href^='#SG-'], a.item, a.notice-row, a.data-link, a.library-link, a.history-link, a.prepare";
let returnTo;
content.addEventListener("click", (event) => {
  const row = event.target.closest(returnLinks + ", .followups a");
  if (row && !event.metaKey && !event.ctrlKey && !event.shiftKey) {
    returnTo = {
      url: location.hash,
      id: row.hash,
      selector: row.closest(".followups") ? ".followups a" : returnLinks,
      offset: row.closest(".data-scroll")?.scrollLeft,
      shown: Number(row.closest("[data-shown]")?.dataset.shown) || 0,
    };
    history.replaceState({ reader: returnTo }, "", location.href);
  }
});
function present(page, p, r) {
  cancelPreload();
  if (history.state?.reader?.url === location.hash)
    returnTo = history.state.reader;
  const resume = returnTo?.url === location.hash ? returnTo.shown : 0;

  document
    .querySelectorAll("header nav a")
    .forEach((a) =>
      a.hash.split("?")[0] ===
      "#" +
        (page === "worklists" || (r && p.from === "worklists")
          ? "contribute"
          : libraryPages.includes(page) ||
              (r && ["data", "organisations"].includes(p.from))
            ? "data"
            : (r && p.from === "impact") || page === "method"
              ? "impact"
              : r
                ? "register"
                : page)
        ? a.setAttribute("aria-current", "page")
        : a.removeAttribute("aria-current"),
    );
  if (libraryPages.includes(page)) {
    mountLibrary(content, page, {
      records,
      release,
      p,
      pack,
      download,
      editions,
      merges,
      requests,
    });
    title(content.querySelector("h1").textContent);
  } else if (page === "impact") {
    title("Scope and impact");
    impactPage(content, records, p, pack, saveFile);
  } else if (page === "archive") showArchive(p, resume);
  else if (r) showDetail(r, p);
  else if (Object.hasOwn(pages, page)) article(page, p);
  else if (["register", "patterns"].includes(page)) directory(page, p, resume);
  else {
    title("Page unavailable");
    content.innerHTML =
      '<article><h1>Page unavailable</h1><p>Search the register for a company or incident ID.</p><form class="filter-row" id="find-record">' +
      searchBox("missing") +
      '<button>Search</button></form><a href="#register">Return to the register</a></article>';
    $("find-record").onsubmit = (e) => {
      e.preventDefault();
      go("register", { days: 0, q: $("missing").value });
    };
  }
  document.querySelector("footer .correction").href = r
    ? pack("contribute", { id: r.id })
    : "#contribute";
  const lead = content.querySelector(
    ".intro .byline, .dataset-meta, .notice-page .lead, .archive-tools",
  );
  if (lead) lead.after(...warningNodes());
  if (returnTo?.url === location.hash) {
    const previous = [...content.querySelectorAll(returnTo.selector)].find(
      (a) => a.hash === returnTo.id,
    );
    const scroller = previous?.closest(".data-scroll");
    const offset = returnTo.offset;
    returnTo = null;
    if (previous) {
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
  if (page === "register" && p.bin && !$("clear").hidden)
    $("summary").scrollIntoView({ block: "center" });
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
  const initialMode = Object.hasOwn(dateViews, p.mode) ? p.mode : "listed";
  const defaultPeriod = patterns ? 90 : fourWeeks;
  const requested =
    p.days === "1" ? 7 : p.days === "30" ? fourWeeks : Number(p.days);
  let period = periods.includes(requested)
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
  title(patterns ? "Patterns in the data" : "Singapore’s breach timeline");
  content.innerHTML = `${heading(records, end, latest, patterns)}
 <div class="switch"><div class=seg role=group aria-label="Date range">${periods.map((h, i) => '<button class=period data-h="' + h + '">' + periodsText[i] + "</button>").join("")}</div></div>
 <div class="tools filter-row">${searchBox()}
 <button id=filters aria-expanded="false" aria-controls="timeline-filters" aria-label="More filters">ICON_FilterLines</button>
 <div id=timeline-filters>
 <select id=basis aria-label="Date basis">${Object.entries(dateViews)
   .map(
     ([key, name]) =>
       `<option value="${key}" ${key === initialMode ? "selected" : ""}>${name}</option>`,
   )
   .join("")}</select>
 <select id=sector aria-label="Sector"><option value="">All sectors</option>${options(sectors, p.sector)}</select>
 <select id=state></select>
 <select id=field aria-label="Information"><option value="">All data types</option>${options(fields, p.field)}</select></div>${resetButton()}</div>
 <div id="active-filters"></div>
 <div id="earlier" aria-live="polite" hidden></div>
 ${patterns ? "" : '<button id="trend" aria-controls="chart chart-options" aria-expanded="false"><span></span><span class="mini-plot" aria-hidden="true"></span></button>'}
 <div id="chart"></div><div class="chart-options" id="chart-options"><div class=readout id=readout></div><select id="choose-date" aria-label="Choose a date or period"></select>${coverageTable()}</div>
 <div id=summary class=split><span id=count aria-live=polite></span><button id=clear hidden></button>${
   patterns
     ? ""
     : `<label class=sorter>Sort by <select id=sort aria-label="Sort by">${Object.entries(
         orders,
       )
         .map(
           ([k, v]) =>
             `<option value="${k}" ${sort === k ? "selected" : ""}>${v}</option>`,
         )
         .join("")}</select></label>`
 }</div>
 <div id=rows tabindex="-1"></div><div id=endnote></div>`;
  const q = $("q"),
    basis = $("basis"),
    sector = $("sector"),
    state = $("state"),
    field = $("field"),
    rows = $("rows"),
    chart = $("chart");
  const intro = content.querySelector(".intro");
  const tools = content.querySelector(".tools");
  const updates = content.querySelector(".followups");
  const chips = $("active-filters"),
    chooser = $("choose-date");
  (updates || intro).insertAdjacentElement(
    updates ? "beforebegin" : "beforeend",
    tools,
  );
  tools.after(chips, $("earlier"));
  const trend = $("trend");
  if (trend)
    trend.onclick = () => {
      trend.setAttribute(
        "aria-expanded",
        String(trend.getAttribute("aria-expanded") !== "true"),
      );
    };
  if (!patterns) {
    const jump = document.createElement("button");
    jump.className = "jump-list";
    jump.textContent = "Jump to incidents ↓";
    jump.onclick = () => {
      const target = rows.querySelector(".item") || rows;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: "start" });
    };
    intro.querySelector(".byline").append(jump);
  }
  q.value = p.q || "";
  const toggle = (open) => {
    $("filters").setAttribute("aria-expanded", open);
    $("filters").parentNode.classList.toggle("expanded", open);
  };
  function setStatuses(value) {
    const pdpc = basis.value === "pdpc";
    state.setAttribute("aria-label", pdpc ? "Outcome" : "Status");
    state.innerHTML = `<option value="">${pdpc ? "All outcomes" : "All statuses"}</option>${options(pdpc ? outcomes : statuses, value)}`;
  }
  setStatuses(p.status);
  toggle(
    !!(initialMode !== "listed" || sector.value || field.value || state.value),
  );
  $("filters").onclick = () =>
    toggle($("filters").getAttribute("aria-expanded") === "false");
  const filters = () => ({
    mode: basis.value,
    period,
    sector: sector.value,
    status: state.value,
    q: q.value,
    field: field.value,
  });
  const params = () => ({
    mode: basis.value,
    days: period,
    sort: sort === "newest" ? null : sort,
    sector: sector.value,
    status: state.value,
    q: q.value,
    field: field.value,
    bin: bin?.join("_"),
    interval: patterns ? String(metric) : null,
  });
  function sync() {
    content.querySelectorAll(".followups a").forEach((link, i) => {
      link.href = pack(latest[i].record.id, params());
    });
    const url = pack(page, params());
    if (location.hash !== url) history.replaceState(null, "", url);
    document.querySelector('nav a[href^="#register"]').href = pack(
      "register",
      params(),
    );
    document.querySelector('nav a[href^="#patterns"]').href = pack("patterns", {
      ...params(),
      days: period,
      bin: null,
    });
  }
  function filter() {
    cancelPreload();
    const initial = resume;
    resume = 0;
    const mode = basis.value,
      listed = mode === "listed",
      pdpc = mode === "pdpc",
      occurred = mode === "occurred";
    const splitCounts = (primary, n) =>
      listed
        ? [primary + " by disclosure date", n - primary + " by PDPC date"]
        : pdpc
          ? [number(primary, "undertaking"), number(n - primary, "decision")]
          : [primary + " confirmed", n - primary + " reported"];
    const searching = !!q.value.trim();
    if (updates) updates.hidden = searching || !!bin;
    if (trend) trend.hidden = searching;
    chart.hidden = chart.nextElementSibling.hidden = searching && !patterns;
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
        $("filters").focus({ preventScroll: true });
      };
      chips.append(remove);
    }
    const n = chips.childElementCount;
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
      ? `<a href="${esc(pack(page, { ...params(), days: 0, bin: null }))}">Show all dates · ${outside.length} more ${outside.length === 1 ? "match" : "matches"} →</a>`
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
      number(visible.length, mode === "news" ? "disclosure" : "incident") +
      " · " +
      (pdpc
        ? number(publications(visible), "PDPC publication")
        : occurred
          ? "by incident date"
          : bin
            ? "selected dates"
            : period
              ? "in " + periodsText[periods.indexOf(period)]
              : "all dates");
    $("clear").hidden = !bin;
    if (bin) $("clear").textContent = dateLabel(...bin) + " ×";
    $("clear").onclick = () => {
      bin = null;
      filter();
    };
    const days = buckets(list, through, mode, period);
    const unit = !period
      ? "Annual"
      : period === 365
        ? "Monthly"
        : period === 90
          ? "Weekly"
          : "Daily";
    const primaryCount = days.reduce((sum, day) => sum + day.primary, 0);
    const legend = listed
      ? splitCounts(primaryCount, list.length)
      : pdpc
        ? ["Undertakings", "Decisions"]
        : statuses;
    const peak = Math.max(1, ...days.map((d) => d.n));
    if (trend) {
      const noun = listed
        ? "listings"
        : pdpc
          ? "PDPC dates"
          : occurred
            ? "incident dates"
            : "disclosures";
      trend.firstElementChild.textContent = unit + " " + noun;
      trend.lastElementChild.innerHTML = days
        .map(
          ({ n }) =>
            `<i style="height:${n ? Math.max(12, (n / peak) * 100) : 5}%;opacity:${n ? 1 : 0.2}"></i>`,
        )
        .join("");
    }
    const range = period
      ? dateLabel(shift(through, 1 - period), through)
      : "All recorded dates";
    const step = Math.ceil(
      days.length / (period === fourWeeks || period === 90 ? 6 : 7),
    );
    chart.innerHTML = `<div class="split caption"><b>${unit} ${listed ? "listings" : pdpc ? "incidents by PDPC date" : occurred ? "incident dates" : "disclosures"} · ${range}</b><div class=legend><span>${legend[0]}</span><span>${legend[1]}</span></div></div><div class="plot ${!period ? "annual" : ""}">
  ${days
    .map(({ from, to, n, primary }, i) => {
      const text = [dateLabel(from, to), ...splitCounts(primary, n)].join(", ");
      const axis = !period
        ? from.slice(0, 4)
        : period === 365
          ? new Date(from + "T00:00:00Z").toLocaleDateString("en-GB", {
              month: "short",
              timeZone: "UTC",
            })
          : format(from, false);
      return `<button class=day data-i="${i}" aria-label="${text}" aria-pressed="${from === bin?.[0]}" ${n ? "" : "disabled"}><i class=bar style="height:${(n / peak) * 100}%;${n ? "background:linear-gradient(to top,#3167dc " + (primary / n) * 100 + "%,#afcaff " + (primary / n) * 100 + "%)" : ""}">${n ? "<b>" + n + "</b>" : ""}</i><span>${!period || i % step === 0 ? axis : ""}</span></button>`;
    })
    .join("")}</div>`;
    chooser.innerHTML =
      '<option value="">Choose date</option>' +
      days
        .map(({ from, to, n }, i) =>
          n
            ? `<option value="${i}" ${bin?.[0] === from ? "selected" : ""}>${dateLabel(from, to)} · ${n}</option>`
            : "",
        )
        .join("");
    chooser.disabled = !list.length;
    chooser.onchange = () => {
      const d = days[chooser.value];
      bin = d ? [d.from, d.to] : null;
      if (patterns) go("register", params());
      else filter();
    };
    const hint = !list.length
      ? "No entries for the selected filters."
      : patterns
        ? "Select a bar to open the timeline."
        : occurred
          ? "Only records with a known incident date are shown."
          : "Select a bar to filter.";
    const say = (t) => ($("readout").textContent = t);
    say(hint);
    chart.querySelectorAll(".day").forEach((b) => {
      b.onfocus = b.onmouseenter = () => say(b.getAttribute("aria-label"));
      b.onblur = b.onmouseleave = () => say(hint);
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
    if (!q.value && !bin && chart.offsetHeight)
      move(".bar", { scaleY: [0, 1] }, 0.32);
    rows.innerHTML = "";
    rows.dataset.total = visible.length;
    rows.dataset.shown = "0";
    $("endnote").textContent = listed
      ? "Each incident appears once, by public disclosure date when known or by PDPC publication date otherwise."
      : pdpc
        ? "One PDPC publication can cover several incidents."
        : occurred
          ? "Only incidents with a documented date are shown."
          : "Disclosure dates may be later than the incident.";
    if (!visible.length) {
      rows.innerHTML =
        outside.length || more.length
          ? ""
          : '<p>No entries match these filters. <button class="clear-empty">Reset filters</button></p>';
      const empty = rows.querySelector(".clear-empty");
      if (empty)
        empty.onclick = () => {
          $("reset").click();
          q.focus();
        };
      return;
    }
    if (patterns) {
      if (period >= fourWeeks || !period) {
        const calendar = document.createElement("section");
        calendar.className = "calendar";
        calendar.innerHTML =
          "<h2>Recent calendar</h2><p>Up to 13 weeks in Singapore time. Choose a coloured day to see the incidents.</p>";
        const weeks = document.createElement("div");
        weeks.className = "weeks";
        const labels = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
        const first =
          period === fourWeeks
            ? monday(shift(through, 1 - fourWeeks))
            : shift(monday(through), -84);
        const numWeeks =
          1 +
          Math.round(
            (Date.parse(monday(through)) - Date.parse(first)) / 604800000,
          );
        weeks.style.setProperty("--weeks", numWeeks);
        for (let w = -1; w < numWeeks; w++) {
          let col = document.createElement("div"),
            start = shift(first, w * 7);
          col.innerHTML =
            "<small>" + (w < 0 ? "" : format(start, false)) + "</small>";
          for (let i = 0; i < 7; i++) {
            const d = shift(start, i),
              matches = list.filter((r) => dayOf(r, mode) === d);
            if (w < 0) {
              col.insertAdjacentHTML(
                "beforeend",
                "<span>" + labels[i] + "</span>",
              );
              continue;
            }
            const cell = document.createElement(matches.length ? "a" : "span");
            if (d <= through && (!period || d >= shift(through, 1 - period))) {
              cell.className = "cell";
              cell.title =
                format(d) + " · " + number(matches.length, "incident");
              cell.setAttribute("aria-label", cell.title);
              if (matches.length) {
                cell.href = pack("register", { ...params(), bin: d + "_" + d });
                cell.textContent = matches.length;
                cell.style.background = ["", "#dceaff", "#a5c7ff", "#3068d9"][
                  Math.min(3, matches.length)
                ];
                if (matches.length >= 3) cell.style.color = "white";
              }
            }
            col.append(cell);
          }
          weeks.append(col);
        }
        calendar.append(weeks);
        rows.append(calendar);
      }
      const detailLink = (id) => pack(id, { ...params(), from: "patterns" });
      rows.append(
        timingSection(list, metric, detailLink, (value) => {
          metric = value;
          sync();
        }),
        effectSection(list, detailLink, mode),
      );
      for (const [key, heading, note] of [
        [
          "sector",
          "By sector",
          "One sector per incident. Counts reflect reporting coverage.",
        ],
        [
          "information",
          "Information mentioned",
          "Data types can overlap and may include possible exposure.",
        ],
      ]) {
        const groups = countBy(list, key);
        const section = document.createElement("section");
        section.innerHTML = "<h2>" + heading + "</h2><p>" + note + "</p>";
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
        rows.append(section);
      }
      return;
    }
    const ordered = orderRows(visible, mode, sort);
    const byMonth = ["newest", "oldest"].includes(sort);
    const note =
      sort === "largest"
        ? "Ranked by reported people across all locations. Other units and unknown counts appear last."
        : sort === "updated"
          ? "Ordered by the latest dated follow-up or original listing. Filters and chart use " +
            dateLabels[mode] +
            " dates."
          : "";
    if (note) rows.innerHTML = '<p class="order-note">' + esc(note) + "</p>";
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
              ? "Reported people"
              : "No headcount"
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
          section.innerHTML = `<h2 class=week>${esc(heading)} <span>${number(size, "incident")}</span></h2>`;
        }
        const link = document.createElement("a");
        link.className = "item";
        link.href = pack(r.id, params());
        const tag = pdpc ? r.regulatory.outcome : r.status;
        const hour = !byMonth
          ? d.slice(0, 4)
          : (listed || mode === "news") && r.disclosed?.includes("T")
            ? r.disclosed.slice(11, 16) + " SGT"
            : "";
        const changed = activity(r, mode);
        const status = reviews[r.id]?.stage;
        const hint =
          changed > d
            ? "Updated " +
              format(changed, !period || changed.slice(0, 4) !== d.slice(0, 4))
            : r.notified
              ? "Notice " +
                format(
                  r.notified,
                  !period || r.notified.slice(0, 4) !== d.slice(0, 4),
                )
              : status;
        const amount =
          sort === "largest" && r.profile.scale.people
            ? rankedCount(r)
            : r.impact
              ? impact(r)
              : "";
        const meta = [
          listed && !r.disclosed ? "PDPC publication" : "",
          r.sector,
          amount,
          hint || number(r.sourceCount ?? r.sources.length, "source"),
        ].filter(Boolean);
        link.innerHTML = `<time datetime="${d}">${format(d, false)}<small>${hour}</small></time>
      <span class=story>${brand(r)}
        <span class=story-head><strong>${esc(r.organisation)}</strong>
        <span class="tag ${(pdpc ? tag !== "Voluntary undertaking" : tag === "Reported") ? "pending" : ""}">${esc(tag)}</span></span>
        <span class=story-title>${esc(caption(r))}</span>
        <span class=meta>${meta.map((v) => `<span>${esc(v)}</span>`).join("")}</span>
      </span>ICON_ChevronRight`;
        return { parent: section, node: link, target: link };
      },
      initial,
    );
    move(rows, { opacity: [0.55, 1] }, 0.14);
  }
  if ($("sort"))
    $("sort").onchange = () => {
      sort = $("sort").value;
      filter();
    };
  for (const el of [q, sector, field, state])
    el.oninput = () => {
      bin = null;
      filter();
    };
  document.querySelectorAll(".period").forEach(
    (b) =>
      (b.onclick = () => {
        period = +b.dataset.h;
        bin = null;
        filter();
      }),
  );
  basis.onchange = () => {
    setStatuses(state.value);
    bin = null;
    metric = basis.value === "pdpc" ? 3 : 0;
    filter();
  };
  $("reset").onclick = () => {
    basis.value = "listed";
    setStatuses("");
    toggle(false);
    sort = "newest";
    if ($("sort")) $("sort").value = sort;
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
  if (link.hash === location.hash) focusPage();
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
      if (row) row = await store.record(page, controller.signal);
      else {
        const [all, publications] = await Promise.all([
          store.complete(controller.signal),
          page === "archive" ? store.archive(controller.signal) : null,
        ]);
        if (task !== controller || location.hash !== expected) return;
        records = all;
        if (publications) archive = publications;
      }
      if (controller.signal.aborted) throw Error("Request timed out");
    } catch {
      if (task !== controller || location.hash !== expected) return;
      resetLoad();
      notice.innerHTML = `<span>${row ? "Incident details" : "Archive"} unavailable.</span> <button type="button">Retry</button> <a href="${row ? "incidents/" + row.id + ".html" : "read.html"}">Open static copy</a> <button type="button" aria-label="Dismiss">×</button>`;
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
      '<span>View unavailable.</span> <a href="read.html">Browse the static register</a>';
    notice.hidden = false;
    throw error;
  }
}
content.addEventListener("input", resetLoad, true);
window.onhashchange = render;
render();

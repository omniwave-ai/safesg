import {headline,editorial} from "./newsroom.js";
import { projectSection } from "./projects.js";
import briefs from "../data/briefs.json" with { type: "json" };
import { level } from "./selection.js";
import { origin } from "./pages.js";
import { mountChanges } from "./edition-changes.js";
import { esc, impact, searchRecords } from "./model.js";
import { brand, resetButton, searchBox, rankedCount } from "./reading.js";
import { historyPage, stamp, matchNames } from "./organisation.js";
import { organisations, workTypes, worklists, workCSV } from "./public-data.js";

export const libraryPages = ["organisations", "worklists", "releases", "api"];

// A published figure can be useful even when it cannot support a people count.
export function taskCount(r) {
  const { people, basis } = r.profile.scale;
  if (people != null) return rankedCount(r);
  if (!r.impact)
    return r.figures?.length
      ? "Separate figures only · A combined total is unknown"
      : "No total reported";
  const reason =
    {
      "Possible number or upper bound": "Possible extent only",
      "No distinct people count": "Distinct people unknown",
      "Extent unconfirmed": "Exposure unconfirmed",
      "Lower bound only": "Minimum only",
    }[basis] || basis;
  return impact(r) + " · " + reason;
}

const entryCount = (n) => n + " incident" + (n === 1 ? "" : "s");
const source = (url, text) =>
  `<a href="${esc(url)}" target=_blank rel="noopener noreferrer">${esc(text)} ↗</a>`;
const changesText = ({ changes: c, assessmentChanges }) => {
  if (!c) return "First saved edition";
  return (
    [
      c.added && c.added + " added",
      c.revised && c.revised + " revised",
      c.removed && c.removed + " retired",
      assessmentChanges &&
        (assessmentChanges === 1
          ? "1 harm assessment updated"
          : assessmentChanges + " harm assessments updated"),
    ]
      .filter(Boolean)
      .join(" · ") || "No incident changes"
  );
};
function archivePage(editions, release, merges) {
  return `<h1>Dataset releases</h1>
 <p>${editions[0]?.changes ? `<b>Edition ${esc(editions[0].version)}</b> · ${changesText(editions[0])}. ` : ""}Compare ${editions.length} editions or subscribe to <a href="${location.protocol === "file:" ? "https://breaches.01-digital.com/" : ""}updates.xml">updates and corrections via RSS</a>.</p>
 <div id="edition-changes"></div>
 ${briefs.length ? "<h2>Quarterly briefs</h2>" + briefs.map((b) => `<p><a href="${location.protocol === "file:" ? origin : ""}reports/${b.quarter.toLowerCase()}">${esc(b.quarter.replace("-", " "))} · ${esc(b.headline)} →</a></p>`).join("") : ""}
 <h2>Download an edition</h2>
 ${merges.length ? `<details class="merge-notes"><summary>Why did the incident count change?</summary>${merges.map((m) => `<p>In ${esc(m.edition)}, ${esc(m.id)} was merged into <a href="#${m.into}">${m.into}</a>. ${esc(m.reason)} ${source(m.source, "Evidence")}</p>`).join("")}</details>` : ""}
 ${editions
   .map(
     (
       e,
     ) => `<section class=edition><div><h2>${esc(e.version)} ${e.version === release.version ? "<small>Current</small>" : ""}</h2>
 <p>${entryCount(e.records)} · ${changesText(e)}</p></div>
 <div class=edition-downloads>${[
   ["incidents.csv", "CSV"],
   ["incidents.json", "JSON"],
   ["manifest.json", "Checksums"],
   ...(e.assessmentChanges !== undefined
     ? [["harm.csv", "Harm ratings (CSV)"]]
     : []),
 ]
   .map(
     ([name, title]) =>
       `<a download="safesg-${e.version}-${name}" href="${e.path}${name}" aria-label="${title} for ${e.version}">${title} ↓</a>`,
   )
   .join("")}</div></section>`,
   )
   .join("")}
 <h2>Reproduce a result</h2><p>Save the edition number and filters with your analysis. Compare your file’s SHA-256 with the manifest for that edition. The <a href="releases/index.json">release index</a> lists each directory and its manifest checksum.</p>`;
}
export function apiPage(records, release, offline = false) {
  const example = records[0].id;
  const links = [
    ["index.json", "Current edition, coverage and links"],
    ["incidents.json", "All incident summaries with IDs and record paths"],
    [
      "incidents/" + example + ".json",
      "Example record with evidence and updates",
    ],
    ["organisations.json", "Organisation names and incident IDs"],
    ["suppliers.json", "Named service providers, incident IDs and sources"],
    ["worklists.json", "Contributor tasks and incident IDs"],
  ];
  return `<h1>Read-only API</h1><p>Download the register and its supporting evidence as JSON. Edition ${esc(release.version)} contains ${entryCount(records.length)}. <a href="#research">Research downloads →</a></p>
 <p class=note>${offline ? "You’re viewing a local copy. Open the files below or serve the site locally to try the example." : "Use GET requests from this site’s origin. No key is required."}</p>
 ${projectSection(offline ? origin : "", true)}
 <h2>Files and endpoints</h2>
 ${links.map(([path, label]) => `<div class=resource-row><a href="api/v1/${path}"><code>api/v1/${path}</code></a><span>${label}</span></div>`).join("")}
 <h2>Personal harm scores</h2><p><a href="${origin}api/v2/harm.json"><code>api/v2/harm.json</code></a> includes each group’s score, band and sources. Join <code>incident_id</code> to the v1 record ID for the same edition. A null score includes a reason. The v1 rating covers the whole incident.</p>
 <p>For this edition, save the <a href="${origin}releases/${esc(release.version)}/harm.json">ratings file</a> and <a href="${origin}releases/${esc(release.version)}/harm-manifest.json">checksums</a>. The <a href="${origin}releases/${esc(release.version)}/incidents/${esc(example)}.json">archived incident JSON</a> includes an <code>assessment</code> when available. The compilation date applies to the edition.</p>
 <h2>Read an incident</h2><p>With the site served over HTTP, run this JavaScript on the site. Each summary has a record path relative to the API directory.</p>
 <pre class=api-code><code>const api = new URL("./api/v1/", location.href)
const get = async path =&gt; {
  const response = await fetch(new URL(path, api))
  if (!response.ok) throw Error(response.statusText)
  return response.json()
}
const { records } = await get("incidents.json")
const { record } = await get(records[0].record)
console.log(record.id, record.organisation)</code></pre>
 <p>Filter the returned records locally. The API serves the latest build. A retired ID returns a <code>merged</code> object with its replacement under <code>into</code>. For a fixed analysis use a <a href="#releases">specific edition</a>. Blank counts mean unknown. Keep the population scope and qualifier with each estimate.</p>`;
}
// Use the same filters for the list, URL, correction template and export.
export function mountLibrary(
  root,
  page,
  {
    records,
    release,
    requests,
    notes,
    editions,
    editionChanges,
    merges,
    p,
    pack,
    download,
  },
) {
  const work = page === "worklists",
    group = page === "organisations";
  const groups = group ? organisations(records) : null;
  const target = group && records.find((r) => r.id === p.id);
  let html = "";
  if (page === "releases") html = archivePage(editions, release, merges);
  else if (page === "api")
    html = apiPage(records, release, location.protocol === "file:");
  else if (target) {
    const state = { q: p.q, group: p.group, page: p.page };
    html = historyPage(groups, groups.get(target.organisation), {
      notes,
      edition: release.version,
      back: pack("organisations", state),
      incident: (r) =>
        pack(r.id, { from: "organisations", org: target.id, ...state }),
      organisation: (r) => pack("organisations", { ...state, id: r.id }),
    });
  } else
    html = `<h1>${work ? "Contributor tasks" : "Organisation histories"}</h1>
  <p>${work ? 'Pick a fact to check against a public source. <a href="#contribute">Suggest a correction or share a source →</a>' : "Search " + groups.size + " organisations across " + records.length + " incidents."}</p>
  <div class="library-filter filter-row">${searchBox("library-q", work ? "incidents" : "organisations")}
  <select id=library-mode aria-label="${work ? "Task" : "Incidents per organisation"}">${
    work
      ? Object.entries(workTypes)
          .map(([k, v]) => `<option value="${k}">${v.title}</option>`)
          .join("")
      : '<option value="">All organisations</option><option value="repeat">Multiple incidents</option>'
  }</select>${resetButton("library-reset")}</div>
  ${work ? "<p class=note id=library-guide></p>" : ""}
  <div class="split library-count"><span role=status id=library-count></span>${work ? "<button id=library-export>ICON_Download01 Task CSV</button>" : ""}</div>
  <div id=library-results></div><div class=data-pager id=library-pager><button id=lib-left>← Previous</button><span id=lib-page></span><button id=lib-right>Next →</button></div>`;
  root.innerHTML = `<article class=library>${html}</article>`;
  const $ = (id) => root.querySelector("#" + id);
  if (page === "releases")
    mountChanges($("edition-changes"), {
      editions,
      editionChanges,
      p,
      pack,
      download,
    });
  if (!$("library-mode")) return;
  const choices = $("library-mode"),
    query = $("library-q"),
    result = $("library-results");
  const lists = work ? worklists(records, requests) : null;
  const initial = work ? "notice" : "";
  choices.value =
    work && Object.hasOwn(workTypes, p.task)
      ? p.task
      : group && p.group === "repeat"
        ? "repeat"
        : initial;
  query.value = (p.q || "").slice(0, 180);
  let num = Number.isSafeInteger(+p.page) && +p.page > 0 ? +p.page : 1;
  function draw() {
    const key = choices.value,
      spec = work ? workTypes[key] : null;
    const matches = searchRecords(query.value);
    const all = work
      ? lists[key].filter(matches)
      : [...groups.values()].filter(
          (rows) => (!key || rows.length > 1) && matchNames(rows, query.value),
        );
    const pages = Math.max(1, Math.ceil(all.length / 10));
    num = Math.min(num, pages);
    const state = {
      q: query.value,
      [work ? "task" : "group"]: key === initial ? null : key,
      page: num > 1 ? num : null,
    };
    const url = pack(page, state);
    if (location.hash !== url) history.replaceState(null, "", url);
    if (work) $("library-guide").textContent = spec.guide;
    $("library-count").textContent = work
      ? entryCount(all.length)
      : all.length + " organisation" + (all.length === 1 ? "" : "s");
    if (work) {
      $("library-export").disabled = !all.length;
      $("library-export").onclick = () =>
        download(
          `safesg-${release.version}-${key}.csv`,
          workCSV(all, key, release.version),
        );
    }
    result.innerHTML =
      all
        .slice((num - 1) * 10, num * 10)
        .map((item) => {
          const r = work ? item : item[0];
          const via = work ? null : matchNames(item, query.value);
          const href = work
            ? pack(r.id, { ...state, from: "worklists" })
            : pack("organisations", { ...state, id: r.id });
          return `<div class=library-entry><div><a class=library-link href="${esc(href)}">${brand(r)}<b>${esc(r.organisation)}</b></a>
   ${via?.name ? `<span>${via.label} · ${esc(via.name)}</span>` : ""}<span>${work || via?.row ? (via?.row || r).id + " · " : ""}${stamp(via?.row || r)}</span>
   ${work ? `<p>${esc(headline(r))}</p><small>${esc(taskCount(r))}${level(r) ? " · Potential harm · " + esc(level(r)) : ""}</small>` : ""}</div>${
     work
       ? `<a class=prepare aria-label="Share a source for ${esc(r.organisation)} · ${r.id}" href="${esc(pack("contribute", { ...state, task: key, id: r.id }))}">Share a source →</a>`
       : `<span>${entryCount(item.length)}${via?.row && item.length > 1 ? " total" : ""} →</span>`
   }</div>`;
        })
        .join("") ||
      "<p>No matches. Try a different name or reset the filters.</p>";
    $("library-pager").hidden = pages === 1;
    $("lib-page").textContent = `${num} of ${pages}`;
    $("lib-left").disabled = num === 1;
    $("lib-right").disabled = num === pages;
  }
  function change() {
    num = 1;
    draw();
  }
  choices.onchange = query.oninput = change;
  $("library-reset").onclick = () => {
    query.value = "";
    choices.value = initial;
    change();
  };
  function move(delta) {
    num += delta;
    draw();
    result.querySelector("a")?.focus({ preventScroll: true });
    $("library-count").scrollIntoView({ block: "start" });
  }
  $("lib-left").onclick = () => move(-1);
  $("lib-right").onclick = () => move(1);
  draw();
}

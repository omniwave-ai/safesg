import { esc, format, searchRecords } from "./model.js";
import { brand, resetButton, searchBox, rankedCount } from "./reading.js";
import { claims, labels } from "./claims.js";
import {
  organisations,
  listingDate,
  workTypes,
  worklists,
  workCSV,
} from "./public-data.js";

export const libraryPages = ["organisations", "worklists", "releases", "api"];

const menu = {
  data: "Open data",
  organisations: "Organisations",
  releases: "Releases",
  api: "API",
  worklists: "Contributor tasks",
};
export const libraryLinks = (page) =>
  `<div class=library-links>${page === "data" ? "" : '<span class="crumb">SafeSG /</span>'}${Object.entries(
    menu,
  )
    .filter(([key]) => key !== page)
    .map(
      ([key, title]) =>
        `<a href="#${key}">${title}${page === "data" ? " →" : ""}</a>`,
    )
    .join("")}</div>`;
const entryCount = (n) => n + " incident" + (n === 1 ? "" : "s");
const stamp = (r) =>
  (r.disclosed ? "Disclosed " : "PDPC publication ") + format(listingDate(r));
const source = (url, text) =>
  `<a href="${esc(url)}" target=_blank rel="noopener noreferrer">${esc(text)} ↗</a>`;
const changesText = (c) => {
  if (!c) return "First saved edition";
  return (
    [
      c.added && c.added + " added",
      c.revised && c.revised + " revised",
      c.removed && c.removed + " retired",
    ]
      .filter(Boolean)
      .join(" · ") || "No incident changes"
  );
};
function archivePage(editions, release, merges) {
  return `<h1>Dataset releases</h1>
 <p>These ${editions.length} saved editions preserve the data as it appeared at the time. Changes compare incident records with the preceding saved edition. The full register includes one row per incident.</p>
 ${merges.length ? `<details class="merge-notes"><summary>Why did the incident count change?</summary>${merges.map((m) => `<p>In ${esc(m.edition)}, ${esc(m.id)} was merged into <a href="#${m.into}">${m.into}</a>. ${esc(m.reason)} ${source(m.source, "Evidence")}</p>`).join("")}</details>` : ""}
 ${editions
   .map(
     (
       e,
     ) => `<section class=edition><div><h2>${esc(e.version)} ${e.version === release.version ? "<small>Current</small>" : ""}</h2>
 <p>${entryCount(e.records)} · ${changesText(e.changes)}</p></div>
 <div class=edition-downloads>${[
   ["incidents.csv", "CSV"],
   ["incidents.json", "JSON"],
   ["manifest.json", "Checksums"],
 ]
   .map(
     ([name, title]) =>
       `<a download="safesg-${e.version}-${name}" href="${e.path}${name}" aria-label="${title} for ${e.version}">${title} ↓</a>`,
   )
   .join("")}</div></section>`,
   )
   .join("")}
 <h2>Reproduce a result</h2><p>Save the edition number and filters with your analysis. Compare your file’s SHA-256 with the manifest for that edition. The <a href="releases/index.json">release index</a> lists each directory and its manifest checksum.</p>
 <p class=note>The register covers selected public reports. Later editions can correct older figures. A retired ID may still appear in earlier files.</p>`;
}
function apiPage(records, release) {
  const example = records[0].id;
  const links = [
    ["index.json", "Current edition, coverage and links"],
    ["incidents.json", "All incident summaries with IDs and record paths"],
    [
      "incidents/" + example + ".json",
      "Example record with evidence and updates",
    ],
    ["organisations.json", "Organisation names and incident IDs"],
    ["worklists.json", "Contributor tasks and incident IDs"],
  ];
  return `<h1>Read-only API</h1><p>SafeSG includes a set of static JSON files. Each uses the same reviewed data as the site. Edition ${esc(release.version)} contains ${entryCount(records.length)}.</p>
 <p class=note>${location.protocol === "file:" ? "You’re viewing a local copy. Open the files below or serve the site locally to try the example." : "Use GET requests from this site’s origin. No key is required."}</p>
 ${links.map(([path, label]) => `<div class=resource-row><a href="api/v1/${path}"><code>api/v1/${path}</code></a><span>${label}</span></div>`).join("")}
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
function historyPage(rows, p, pack) {
  const first = rows[0];
  const directory = pack("organisations", {
    q: p.q,
    group: p.group,
    page: p.page,
  });
  return `<a class=return href="${esc(directory)}">← All organisations</a>
 <h1 class=organisation-title>${brand(first)}${esc(first.organisation)}</h1>
 <p>${entryCount(rows.length)} under this name. Entries are ordered by public disclosure or, where unavailable, PDPC publication. People may appear in more than one incident.</p>
 ${rows
   .map((r) => {
     const events = [
       ...claims(r)
         .filter((c) => labels[c.key])
         .map((c) => ({
           date: c.value,
           text:
             labels[c.key] +
             (c.key === "published" ? " · " + r.regulatory.outcome : ""),
           source: c.url,
         })),
       ...r.updates,
     ].sort((a, b) => b.date.localeCompare(a.date));
     return `<section class=org-history><div class=k>${r.id} · ${stamp(r)}</div>
 <h2><a class=history-link href="${esc(pack(r.id, { from: "organisations", org: p.id, q: p.q, group: p.group, page: p.page }))}">${esc(r.title)} →</a></h2>
 <p>${esc(r.summary)}</p><p class=note>${esc(rankedCount(r))} · ${r.sources.length} source${r.sources.length === 1 ? "" : "s"}</p>
 ${events.map((e) => `<div class=history-event><time datetime="${esc(e.date)}">${format(e.date)}</time><span>${source(e.source, e.text)}</span></div>`).join("")}</section>`;
   })
   .join("")}`;
}

// Use the same filters for the list, URL, correction template and export.
export function mountLibrary(
  root,
  page,
  { records, release, requests, editions, merges, p, pack, download },
) {
  const work = page === "worklists",
    group = page === "organisations";
  const groups = group ? organisations(records) : null;
  const target = group && records.find((r) => r.id === p.id);
  let html = "";
  if (page === "releases") html = archivePage(editions, release, merges);
  else if (page === "api") html = apiPage(records, release);
  else if (target) html = historyPage(groups.get(target.organisation), p, pack);
  else
    html = `<h1>${work ? "Contributor tasks" : "Organisation histories"}</h1>
  <p>${work ? "Choose a question and look for a public source. An incident can need more than one check. Preparing a correction saves a file locally." : "Explore " + groups.size + " organisation names across " + records.length + " incidents. Each history uses the exact name in the register. A supplier and its customers can have separate entries."}</p>
  <div class="library-filter filter-row">${searchBox("library-q", work ? "incidents" : "organisations")}
  <select id=library-mode aria-label="${work ? "Task" : "Incidents per organisation"}">${
    work
      ? Object.entries(workTypes)
          .map(([k, v]) => `<option value="${k}">${v.title}</option>`)
          .join("")
      : '<option value="">All organisations</option><option value="repeat">Multiple incidents</option>'
  }</select>${resetButton("library-reset")}</div>
  <p class=note id=library-guide></p>
  <div class="split library-count"><span role=status id=library-count></span>${work ? "<button id=library-export>ICON_Download01 Task CSV</button>" : ""}</div>
  <div id=library-results></div><div class=data-pager id=library-pager><button id=lib-left>← Previous</button><span id=lib-page></span><button id=lib-right>Next →</button></div>`;
  root.innerHTML = `<article class=library>${libraryLinks(page)}${html}</article>`;
  const $ = (id) => root.querySelector("#" + id);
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
          (rows) => (!key || rows.length > 1) && rows.some(matches),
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
    $("library-guide").textContent = work
      ? spec.guide
      : "Newest listing first. Select an organisation to see the evidence for key dates.";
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
          const href = work
            ? pack(r.id, { ...state, from: "worklists" })
            : pack("organisations", { ...state, id: r.id });
          return `<div class=library-entry><div><a class=library-link href="${esc(href)}">${brand(r)}<b>${esc(r.organisation)}</b></a>
   <span>${work ? r.id + " · " : ""}${stamp(r)}</span>
   ${work ? `<p>${esc(r.title)}</p><small>${esc(rankedCount(r))} · ${esc(r.profile.severity)} impact</small>` : ""}</div>${
     work
       ? `<a class=prepare href="${esc(pack("contribute", { ...state, task: key, id: r.id }))}">Prepare correction →</a>`
       : `<span>${entryCount(item.length)} →</span>`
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

import {headline,editorial} from "./newsroom.js";
import { copy } from "./copy.js";
import { listingDate } from "./public-data.js";
import { esc, format, searchRecords } from "./model.js";
import { citationSource } from "./reference.js";
import { level, selectedIncidents, selectedHarm } from "./selection.js";
import { brand, searchBox, resetButton } from "./reading.js";
import { scopeLabel } from "./geography.js";
import { harmCoverage, harmGroups } from "./harm-label.js";

// Labels, sort keys, field coverage and selected CSVs use the same projection.
export const listed = listingDate;
// A confirmed minimum can be useful even when it spans several size bands.
export function explorerPopulation(r) {
  const {scale}=r.profile;
  if(scale.basis==="Lower bound only" && r.impact)
    return {people:r.impact.value, qualifier:r.impact.qualifier, scope:r.impact.scope};
  return {people:scale.people,qualifier:scale.qualifier,scope:r.geography.population_scope};
}
const columns = [
  [
    "organisation",
    "Organisation",
    "Text",
    (r) => r.organisation,
    "The organisation or service named in the record. Open the name to see its sources.",
  ],
  [
    "listed",
    "Listed date",
    "Date",
    listed,
    "First documented public disclosure. If unavailable, we use the principal PDPC publication date. The CSV always includes the date basis alongside it.",
  ],
  [
    "basis",
    "Date basis",
    "Category",
    (r) => (r.disclosed ? "Disclosure" : "PDPC"),
    "Which source supplies the listed date. Neither date establishes when a breach occurred.",
  ],
  [
    "sector",
    "Sector",
    "Category",
    (r) => r.sector,
    "Editorial grouping by the primary service or operator.",
  ],
  [
    "people",
    "People",
    "Number",
    (r) => explorerPopulation(r).people,
    "Reported people, with estimates and minimums identified. The CSV always includes the qualifier and population scope with this number. Counts can overlap. The CSV’s analysis_people column keeps the count used for the Impact chart. Some minimums span several size ranges.",
  ],
  [
    "scope",
    "Population scope",
    "Category",
    (r) => explorerPopulation(r).scope,
    "Where the people count applies. A Singapore service can have users abroad. Other figures only means the source gives another measure or the number affected remains uncertain.",
  ],
  [
    "sources",
    "Sources",
    "Number",
    (r) => r.sources.length,
    "Number of cited sources. Different publications can repeat a single account.",
  ],
  [
    "severity",
    "Potential harm",
    "Text",
    level,
    "Potential harm to one person. Filtering includes incidents with any matching exposure. Sorting uses the highest matching score. Open an incident to see who each rating covers.",
  ],
  [
    "id",
    "Incident ID",
    "Text",
    (r) => r.id,
    "Stable SafeSG identifier for joining files and tracing revisions. Always included in the CSV.",
  ],
  [
    "status",
    "Status",
    "Category",
    (r) => r.status,
    "Evidence status of the incident in this edition.",
  ],
  [
    "disclosed",
    "Disclosure",
    "Date",
    (r) => r.disclosed?.slice(0, 10),
    "Earliest substantiated public disclosure we found for the Singapore connection.",
  ],
  [
    "published",
    "PDPC publication",
    "Date",
    (r) => r.regulatory?.published,
    "Date of the principal regulatory publication. A publication can cover several incidents.",
  ],
  [
    "outcome",
    "PDPC outcome",
    "Category",
    (r) => r.regulatory?.outcome,
    "Principal regulatory outcome. Read the incident updates for later decisions.",
  ],
  [
    "notified",
    "People notified",
    "Date",
    (r) => r.notified?.slice(0, 10),
    "Documented date of individual notification. An absent date does not establish whether notice was given.",
  ],
  [
    "information",
    "Data types",
    "List",
    (r) => r.information.join(" | "),
    "Types of information involved. Multiple categories can apply to the same record.",
  ],
  [
    "title",
    "Headline",
    "Text",
    (r) => headline(r),
    "Short description of the incident as reported.",
  ],
  [
    "qualifier",
    "Qualifier",
    "Category",
    (r) => explorerPopulation(r).qualifier,
    "Indicates whether the reported headcount is exact, approximate or a minimum.",
  ],
].map(([key, label, type, value, description]) => ({
  key,
  label,
  type,
  value,
  description,
}));
const byKey = new Map(columns.map((c) => [c.key, c]));
const defaults = columns.slice(0, 8).map((c) => c.key);
const collator = new Intl.Collator("en-SG", {
  numeric: true,
  sensitivity: "base",
});
const missing = (v) => v == null || v === "";
function matchingScore(r, band) {
  let highest = null;
  for (const group of harmGroups(r)) {
    if (group.score == null || (band && group.band !== band)) continue;
    if (highest === null || group.score > highest) highest = group.score;
  }
  return highest;
}
export function sortData(rows, key, desc, band = "") {
  const value =
    key === "severity"
      ? (r) => matchingScore(r, band)
      : (byKey.get(key) || byKey.get("listed")).value;
  return [...rows].sort((a, b) => {
    const av = value(a),
      bv = value(b);
    const order =
      missing(av) || missing(bv)
        ? Number(missing(av)) - Number(missing(bv))
        : (desc ? -1 : 1) *
          (typeof av === "number" ? av - bv : collator.compare(av, bv));
    return order || a.id.localeCompare(b.id);
  });
}
export function selectionCSV(rows, keys, context) {
  const fields = new Set(["id", ...keys]);
  if (fields.has("listed")) fields.add("basis");
  if (fields.has("people")) {
    fields.add("qualifier");
    fields.add("scope");
  }
  const selected = [...fields].map((k) => byKey.get(k)).filter(Boolean);
  if(fields.has("people")) selected.push(
   {key:"analysis_people",value:r=>r.profile.scale.people},
   {key:"analysis_qualifier",value:r=>r.profile.scale.qualifier},
   {key:"analysis_basis",value:r=>r.profile.scale.basis}
 );
 return selectedIncidents(rows, selected, context);
}
function display(c, r) {
  const val = c.value(r);
  if (missing(val))
    return '<span class=empty-value aria-label="Unknown">—</span>';
  if (c.type === "Date") return format(val);
  if (c.key === "scope") return esc(scopeLabel(val));
  if (c.key === "people") {
    const prefix = explorerPopulation(r).qualifier;
    return (
      (prefix && prefix !== "exact" ? esc(prefix) + " " : "") +
      val.toLocaleString("en-SG")
    );
  }
  return esc(val);
}
function fieldSummary(c, rows) {
  const values = rows.map(c.value).filter((v) => !missing(v));
  const n = values.length,
    total = rows.length;
  const coverage = total ? Math.round((n * 100) / total) : 0;
  const unique = new Map();
  for (const v of values) unique.set(v, (unique.get(v) || 0) + 1);
  const top = [...unique].sort((a, b) => b[1] - a[1]).slice(0, 3);
  let sample = "";
  if (n && ["Number", "Date"].includes(c.type)) {
    const sorted = values
      .sort(collator.compare)
      .map((v) =>
        c.type === "Number" ? v.toLocaleString("en-SG") : format(v),
      );
    sample =
      esc(sorted[0]) + (unique.size > 1 ? " – " + esc(sorted.at(-1)) : "");
  } else if (n && c.type === "Category")
    sample = top.map(([v, n]) => esc(v) + " (" + n + ")").join(" · ");
  else if (n) sample = unique.size + " distinct values";
  return `<div class=field-line><div><strong>${c.label}</strong><code>${c.key} · ${c.type}</code></div><div>${c.description}${sample ? `<small>${sample}</small>` : ""}</div>
 <div><strong>${total ? coverage + "% filled" : "No rows"}</strong><meter value="${coverage}" max="100" aria-label="${c.label} populated"></meter>${total - n} blank</div></div>`;
}
const unique = (values) => [...new Set(values)].sort(collator.compare);
const options = (list, label) =>
  list
    .map(
      (v) => `<option value="${esc(v)}">${esc(label ? label(v) : v)}</option>`,
    )
    .join("");
const pageSize = 10;
export function mountExplorer(root, { records, release, p, pack, download }) {
  const el = (id) => root.querySelector("#" + id);
  const years = unique(records.map((r) => listed(r).slice(0, 4))).reverse();
  root.innerHTML = `<header class=dataset>
 <h1>Singapore breach register</h1>
 <p class="overview">${records.length} incidents · ${years.at(-1)} to ${format(release.through)}</p></header>
 <div class="data-nav split"><div class=views>${[
   ["table", "Data table"],
   ["fields", "Field guide"],
   ["history", "History"],
 ]
   .map(([key, label]) => `<button data-view="${key}">${label}</button>`)
   .join("")}</div>
 <div class=data-actions><button id=share-view>ICON_Link01 ${location.protocol === "file:" ? "Copy view ID" : "Copy link"}</button><button id=cite-view aria-expanded="false" aria-controls="selection-citation">Cite</button><button id=export-view>ICON_Download01 Filtered CSV</button></div></div>
 <div id=share-result role=status></div>
 <div id=selection-citation class=dataset-citation hidden>
 <p class=citation-text>${citationSource(release)}<span id=selection-description></span></p>
 <button id=copy-citation>Copy citation</button><span id=cite-result role=status></span>
 </div>
 <div id="rating-download"><p>Each incident can affect several groups. The ratings file includes every group in the matching incidents, even if you filter by one level. A blank score means we have no rating for that group.</p>
 <button id=dexport-ratings>Harm ratings (CSV) ↓</button>
 </div>
 <div class="data-filters filter-row">
 ${searchBox("dq")}
 <button id="dtoggle" aria-controls="dchoices" aria-expanded="false" type="button">Filters</button>
 ${resetButton("dreset")}
 <div id="dchoices">
 <select aria-label="Listed year" id=dyear><option value="">All years</option>${options(years)}</select>
 <select aria-label="Sector" id=dsector><option value="">All sectors</option>${options(unique(records.map((r) => r.sector)))}</select>
 <select aria-label="Date basis" id=dbasis><option value="">All records</option><option value="disclosure">Has disclosure</option><option value="pdpc">PDPC date used</option><option value="both">Both dates</option></select>
 <select aria-label="Potential harm" id=dseverity><option value="">All ratings</option>${options(["Very high", "High", "Moderate", "Limited"])}<option value="none">No rating</option></select>
 <select aria-label="Population scope" id=dscope><option value="">All populations</option>${options(unique(records.map((r) => explorerPopulation(r).scope)), scopeLabel)}</select>
 </div></div>
 <div id="dactive"></div>
 <div class="data-tools split"><span id=dcount role=status></span>
 <div id=column-menu>
 <button id=dcolumns aria-haspopup="dialog" aria-controls="column-picker">Columns <span id=column-count></span> ICON_ChevronDown</button>
 <dialog id=column-picker aria-labelledby=picker-title>
 <h2 id=picker-title>Choose columns</h2>
 <div class=column-list>${columns.map((c) => `<label><input type=checkbox value="${c.key}" ${c.key === "organisation" ? "disabled" : ""}>${c.label}</label>`).join("")}</div>
 <div class=column-actions><button id=ddefault>Default columns</button><button id=ddone class=dark>Done</button></div></dialog>
 <div id=column-steps role=group aria-label="Browse columns">
 <button id=dleft aria-label="Previous column">ICON_ChevronLeft</button>
 <select id=visible-field aria-label="Visible column"></select><button id=dright aria-label="Next column">ICON_ChevronRight</button>
 </div></div></div>
 <div id=data-result></div>
 <div class="data-pager split"><span id=drange></span><div><button id=dprev aria-label="Previous page">←</button><span id=dpage></span><button id=dnext aria-label="Next page">→</button></div></div>`;
  const ratingExport=el("dexport-ratings");
  const controls = {
    q: el("dq"),
    year: el("dyear"),
    basis: el("dbasis"),
    sector: el("dsector"),
    severity: el("dseverity"),
    scope: el("dscope"),
  };
  const toggle = el("dtoggle");
  const filterState = () => {
    const filters = Object.values(controls).filter(
      (c) => c !== controls.q && c.value,
    );
    toggle.textContent = filters.length
      ? "Filters (" + filters.length + ")"
      : "Filters";
    const active = el("dactive");
    active.replaceChildren();
    if (toggle.getAttribute("aria-expanded") === "true") return;
    for (const filter of filters) {
      const chip = document.createElement("button");
      const label = filter.selectedOptions[0].text;
      chip.textContent = label + " ×";
      chip.setAttribute("aria-label", "Remove " + label);
      chip.onclick = () => {
        filter.value = "";
        refresh();
        toggle.focus({ preventScroll: true });
      };
      active.append(chip);
    }
  };
  toggle.onclick = () => {
    toggle.setAttribute(
      "aria-expanded",
      String(toggle.getAttribute("aria-expanded") !== "true"),
    );
    filterState();
  };
  const checks = [...root.querySelectorAll("#column-menu input")];
  const chosen = () => checks.filter((c) => c.checked).map((c) => c.value);
  const applyKeys = (keys) =>
    checks.forEach((c) => (c.checked = c.disabled || keys.includes(c.value)));
  applyKeys(p.cols ? p.cols.split(",") : defaults);
  for (const [key, c] of Object.entries(controls)) {
    c.value = (p[key] || "").slice(0, 180);
    if (c.selectedIndex === -1) c.value = "";
  }
  let view = ["fields", "history"].includes(p.view) ? p.view : "table";
  let sort = chosen().includes(p.by)
    ? p.by
    : chosen().includes("listed")
      ? "listed"
      : "organisation";
  let desc = ["asc", "desc"].includes(p.dir)
    ? p.dir === "desc"
    : sort === "listed";
  let page = Number.isSafeInteger(+p.page) && +p.page > 0 ? +p.page : 1;
  let filtered = [],
    hash = "";
  const menu = el("column-menu");
  const picker = el("column-picker");
  el("dcolumns").onclick = () => picker.showModal();
  el("ddone").onclick = () => picker.close();
  picker.onclick = (e) => {
    if (e.target !== picker) return;
    const rect = picker.getBoundingClientRect();
    if (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    )
      picker.close();
  };

  // Both swipe and the step buttons use the rendered column boundaries.
  function bindColumns(scroller, offset) {
    const left = el("dleft"),
      right = el("dright");
    const fields = [...scroller.querySelectorAll("thead th")].slice(1);
    const position = (th) => th.offsetLeft - fields[0].offsetLeft;
    const picker = el("visible-field");
    picker.replaceChildren(
      ...fields.map((th) => {
        const key = th.querySelector("button").dataset.by;
        return new Option(byKey.get(key).label, key);
      }),
    );
    picker.onchange = () => {
      const th = fields[picker.selectedIndex];
      if (th) scroller.scrollLeft = position(th);
    };
    function updateSteps() {
      if (!scroller.isConnected) return;
      if (fields.length)
        picker.selectedIndex = fields.reduce(
          (nearest, th, i) =>
            Math.abs(position(th) - scroller.scrollLeft) <
            Math.abs(position(fields[nearest]) - scroller.scrollLeft)
              ? i
              : nearest,
          0,
        );
      left.disabled = scroller.scrollLeft <= 1;
      right.disabled =
        scroller.scrollLeft + scroller.clientWidth >= scroller.scrollWidth - 1;
    }
    left.onclick = () => {
      const prev = fields.findLast(
        (th) => position(th) < scroller.scrollLeft - 1,
      );
      if (prev) scroller.scrollLeft = position(prev);
    };
    right.onclick = () => {
      const next = fields.find((th) => position(th) > scroller.scrollLeft + 1);
      if (next) scroller.scrollLeft = position(next);
    };
    scroller.onscroll = updateSteps;
    scroller.scrollLeft = offset;
    updateSteps();
  }

  function paint() {
    filterState();
    const keys = chosen();
    if (!keys.includes(sort)) {
      sort = keys.includes("listed") ? "listed" : "organisation";
      desc = sort === "listed";
    }
    const values = Object.fromEntries(
      Object.entries(controls).map(([k, c]) => [k, c.value]),
    );
    const { q, year, sector, scope, basis, severity } = values;
    const dated = (r) =>
      !basis ||
      (basis === "disclosure"
        ? r.disclosed
        : basis === "pdpc"
          ? !r.disclosed && r.regulatory
          : r.disclosed && r.regulatory);
    const matches = searchRecords(q);
    filtered = sortData(
      records.filter(
        (r) =>
          dated(r) &&
          (!year || listed(r).startsWith(year)) &&
          (!sector || sector === r.sector) &&
          (!scope || scope === explorerPopulation(r).scope) &&
          (!severity ||
            (severity === "none"
              ? harmCoverage(r) === "none"
              : matchingScore(r, severity) !== null)) &&
          matches(r),
      ),
      sort,
      desc,
      severity,
    );
    const revisions =
      view === "history"
        ? filtered
            .flatMap((r) => r.revisions.map((change) => ({ r, change })))
            .sort(
              (a, b) =>
                collator.compare(b.change.edition, a.change.edition) ||
                a.r.id.localeCompare(b.r.id),
            )
        : [];
    const total = view === "history" ? revisions.length : filtered.length;
    const pages = Math.max(1, Math.ceil(total / pageSize));
    page = view === "fields" ? 1 : Math.min(page, pages);
    const start = (page - 1) * pageSize,
      end = Math.min(start + pageSize, total);
    const state = {
      ...values,
      view: view === "table" ? null : view,
      cols: keys.join() === defaults.join() ? null : keys.join(),
      by: sort === "listed" ? null : sort,
      dir: desc === (sort === "listed") ? null : desc ? "desc" : "asc",
      page: page === 1 ? null : page,
    };
    hash = pack("data", state);
    if (location.hash !== hash) history.replaceState(null, "", hash);
    const link = (r) =>
      `<a class=data-link href="${esc(pack(r.id, { ...state, from: "data" }))}">${brand(r)}<span>${esc(r.organisation)}</span></a>`;
    const target = el("data-result");
    root
      .querySelectorAll("[data-view]")
      .forEach((b) => b.setAttribute("aria-pressed", b.dataset.view === view));
    el("share-result").replaceChildren();
    el("dcount").textContent =
      `${filtered.length} of ${records.length} incidents` +
      (view === "history" ? " · " + total + " changes" : "");
    el("column-count").textContent = keys.length;
    menu.hidden = view !== "table";
    el("column-steps").hidden = !total || keys.length <= 2;
    el("export-view").disabled = !filtered.length;
    el("export-view").hidden = view !== "table";
    ratingExport.disabled = !filtered.length;
    const filters = Object.values(controls)
      .filter((c) => c.value)
      .map((c) =>
        c === controls.q
          ? "Search for “" + c.value + "”"
          : c.selectedOptions[0].text,
      );
    el("selection-description").textContent = filters.length
      ? " Selection of " +
        filtered.length +
        (filtered.length === 1 ? " incident" : " incidents") +
        " (" +
        filters.join(", ") +
        ")."
      : "";
    el("cite-result").replaceChildren();
    root.querySelector(".data-pager").hidden = view === "fields" || pages <= 1;
    el("drange").textContent =
      `${start + 1}–${end} of ${total} ${view === "history" ? "changes" : "rows"}`;
    el("dpage").textContent = `Page ${page} of ${pages}`;
    el("dprev").disabled = page <= 1;
    el("dnext").disabled = page >= pages;
    if (!total) {
      target.innerHTML = `<p class=no-data>${view === "history" && filtered.length ? "No revisions recorded for these incidents." : "No matching incidents. Try a different name or reset the filters."}</p>`;
      return;
    }
    if (view === "fields") {
      target.innerHTML = columns.map((c) => fieldSummary(c, filtered)).join("");
    } else if (view === "history") {
      target.innerHTML = revisions
        .slice(start, end)
        .map(
          ({ r, change: c }) =>
            `<div class=change-line><div><code>${esc(c.edition)}</code><br>${esc(c.field)}</div><div>${link(r)}<p>${esc(c.reason)}</p></div><a href="${esc(c.source)}" target=_blank rel="noopener noreferrer">Source ↗</a></div>`,
        )
        .join("");
    } else {
      const cols = keys.map((k) => byKey.get(k));
      const offset = target.firstElementChild?.scrollLeft || 0;
      target.innerHTML = `<div class=data-scroll role=region aria-label="Incident table, scroll for more columns" tabindex=0><table aria-label="Singapore breach register"><thead><tr>${cols.map((c) => `<th scope=col class="d-${c.key}" aria-sort="${c.key === sort ? (desc ? "descending" : "ascending") : "none"}"><button data-by="${c.key}">${c.label}<span aria-hidden=true>${c.key === sort ? (desc ? "↓" : "↑") : "↕"}</span></button></th>`).join("")}</tr></thead>
   <tbody>${filtered
     .slice(start, end)
     .map(
       (r) =>
         `<tr>${cols.map((c) => `<td class="d-${c.key}">${c.key === "organisation" ? link(r) : display(c, r)}</td>`).join("")}</tr>`,
     )
     .join("")}</tbody></table></div>`;
      bindColumns(target.firstElementChild, offset);
      target.querySelectorAll("button[data-by]").forEach(
        (b) =>
          (b.onclick = () => {
            const key = b.dataset.by;
            desc =
              sort === key
                ? !desc
                : key === "severity" ||
                  ["Number", "Date"].includes(byKey.get(key).type);
            sort = key;
            refresh();
            target
              .querySelector(`[data-by="${key}"]`)
              .focus({ preventScroll: true });
          }),
      );
    }
  }
  function refresh() {
    page = 1;
    paint();
  }
  for (const c of Object.values(controls)) c.oninput = refresh;
  for (const c of checks) c.onchange = refresh;
  el("ddefault").onclick = () => {
    applyKeys(defaults);
    el("data-result").replaceChildren();
    refresh();
  };
  el("dreset").onclick = () => {
    Object.values(controls).forEach((c) => (c.value = ""));
    applyKeys(defaults);
    el("data-result").replaceChildren();
    sort = "listed";
    desc = true;
    refresh();
  };
  root.querySelectorAll("[data-view]").forEach(
    (b) =>
      (b.onclick = () => {
        view = b.dataset.view;
        refresh();
      }),
  );
  function flip(step) {
    page += step;
    paint();
    const result = el("data-result");
    root.querySelector(".data-tools").scrollIntoView({ block: "start" });
    (result.querySelector(".data-scroll") || result.querySelector("a"))?.focus({
      preventScroll: true,
    });
  }
  el("dprev").onclick = () => flip(-1);
  el("dnext").onclick = () => flip(1);
  el("export-view").onclick = () =>
    download(
      "safesg-" + release.version + "-selection.csv",
      selectionCSV(filtered, chosen(), { release, hash }),
    );
  el("share-view").onclick = () =>
    copy(
      location.protocol === "file:" ? hash : location.href,
      el("share-result"),
      location.protocol === "file:"
        ? "View ID copied. Append it to the SafeSG file address to reopen this view."
        : "Link copied.",
    );
  ratingExport.onclick = () =>
    download(
      "safesg-" + release.version + "-ratings.csv",
      selectedHarm(filtered, { release, hash }),
    );
  el("cite-view").onclick = () => {
    const panel = el("selection-citation");
    panel.hidden = !panel.hidden;
    el("cite-view").setAttribute("aria-expanded", String(!panel.hidden));
  };
  el("copy-citation").onclick = () =>
    copy(
      el("selection-citation").querySelector(".citation-text").textContent,
      el("cite-result"),
      "Citation copied.",
    );
  paint();
}

import { esc, format, tableCSV } from "./model.js";
import { origin } from "./pages.js";

const fieldNames = {
  notice: "Customer guidance",
  disclosed: "Disclosure date",
  discovered: "Detection date",
  notified: "Notification date",
  occurred: "Incident date",
  regulatory: "PDPC record",
  geography: "Population scope",
  impact: "Affected population",
  related: "Related names",
  information: "Data types",
  profile: "Impact assessment",
  assessment: "Incident classification",
  figures: "Reported figures",
  citations: "Evidence links",
  revisions: "Revision history",
};

function changedFields(before, after) {
  const keys = new Set([
    ...Object.keys(before.fields),
    ...Object.keys(after.fields),
  ]);
  const changed = [...keys].filter(
    (name) => before.fields[name] !== after.fields[name],
  );
  return changed.length ? changed : ["revisions"];
}

// Reconstruct the two snapshots. Intermediate edits to the same incident
// count once, and a reverted listing does not count as a move.
export function compareEditions(index, before, after) {
  const first = index.findIndex((e) => e.version === before);
  const last = index.findIndex((e) => e.version === after);
  if (first < 0 || first >= last) throw new Error("Invalid edition range");
  const current = new Map();
  const highlights = new Map();
  let previous;
  for (let i = 0; i <= last; i++) {
    for (const [id, r] of Object.entries(index[i].rows)) {
      if (r) {
        current.set(id, r);
        if (i > first && r.highlight) {
          if (!highlights.has(id)) highlights.set(id, []);
          highlights.get(id).push(r);
        }
      } else {
        current.delete(id);
        highlights.delete(id);
      }
    }
    if (i === first) previous = new Map(current);
  }
  const rows = [];
  let shared = 0,
    revised = 0,
    earlier = 0;
  for (const id of new Set([...previous.keys(), ...current.keys()])) {
    const from = previous.get(id),
      to = current.get(id);
    if (from && to) shared++;
    const noticeChanged =
      from?.notice !== undefined &&
      to?.notice !== undefined &&
      from.notice !== to.notice;
    const sameRecord = from?.fingerprint === to?.fingerprint;
    if (sameRecord && !noticeChanged) continue;
    const change = !from
      ? "Added"
      : !to
        ? "Retired"
        : sameRecord
          ? "Guidance updated"
          : "Revised";
    const moved =
      change === "Revised" && to.date.slice(0, 4) < from.date.slice(0, 4);
    if (change === "Revised") revised++;
    if (moved) earlier++;
    const fields = change === "Revised" ? changedFields(from, to) : [];
    // A later change can supersede an explanation. Only show a revision
    // if its field still has that value and differs from the starting value.
    let highlight = highlights
      .get(id)
      ?.findLast(
        (r) =>
          fields.includes(r.highlight.field) &&
          r.fields[r.highlight.field] === to.fields[r.highlight.field],
      )?.highlight;
    if (noticeChanged) {
      fields.push("notice");
      if (!highlight && to.help && to.help !== from.help)
        highlight = { text: to.help, source: to.helpSource };
    }
    rows.push({ id, change, from, to, moved, fields, highlight });
  }
  rows.sort(
    (a, b) =>
      (b.to || b.from).date.localeCompare((a.to || a.from).date) ||
      a.id.localeCompare(b.id),
  );
  return {
    before,
    after,
    shared,
    earlier,
    revised,
    guidance: rows.filter((r) => r.change === "Guidance updated").length,
    added: current.size - shared,
    retired: previous.size - shared,
    rows,
  };
}

export function changesCSV({ before, after, rows }) {
  return tableCSV([
    [
      "from_edition",
      "to_edition",
      "id",
      "change",
      "organisation_before",
      "organisation_after",
      "listed_before",
      "basis_before",
      "listed_after",
      "basis_after",
      "earlier_listing_year",
      "changed_fields",
      "summary",
      "source",
    ],
    ...rows.map(({ id, change, from, to, moved, fields, highlight }) => [
      before,
      after,
      id,
      change,
      from?.organisation,
      to?.organisation,
      from?.date,
      from?.basis,
      to?.date,
      to?.basis,
      from && to ? moved : "",
      fields.join(" | "),
      highlight?.text,
      highlight?.source,
    ]),
  ]);
}

function rowHTML({ id, change, from, to, fields, highlight }, state, pack) {
  const name = esc((to || from).organisation);
  const label = fields
    .map((k) => fieldNames[k] || k[0].toUpperCase() + k.slice(1))
    .join(", ");
  const stamp = (r) =>
    (r.basis === "Disclosure" ? "Disclosed" : r.basis) + " " + format(r.date);
  const changed =
    from && to && (from.date !== to.date || from.basis !== to.basis);
  const detail = changed
    ? stamp(from) + " → " + stamp(to)
    : change + " · " + stamp(to || from);
  const link = to
    ? `<a class="history-link" href="${esc(pack(id, { from: "releases", ...state }))}">${name}</a>`
    : `<b>${name}</b>`;
  const before = origin + "releases/" + esc(state.before) + "/";
  const previous =
    change === "Guidance updated"
      ? ` · <a href="${before}notices.json" download>Previous notices (JSON)</a>`
      : from
        ? ` · <a href="${before}incidents/${esc(id)}">Previous record</a>`
        : "";
  const source = highlight?.source?.startsWith("https://")
    ? ` · <a href="${esc(highlight.source)}" target="_blank" rel="noreferrer">Evidence ↗</a>`
    : "";
  const summary = highlight
    ? `<div class="change-summary">${esc(highlight.text)}</div>`
    : "";
  return `<div class="comparison-row"><div>${link}${summary}<small>${esc(id)}${label ? " · " + esc(label) : ""}${previous}${source}</small></div><span>${esc(detail)}</span></div>`;
}

// Keep a mounted catalogue synchronous on return so the router can restore
// the selected row before it decides where to scroll.
const loaded = new WeakMap();
export async function mountChanges(
  root,
  { editions, editionChanges, p, pack, download },
) {
  if (editions.length < 2) return;
  let index = editionChanges || loaded.get(editions);
  const reader = !index && history.state?.reader;
  const versions = editions.map((e) => e.version).reverse();
  if (!index) {
    root.innerHTML = '<p role="status">Loading edition changes…</p>';
    try {
      const response = await fetch("releases/changes.json");
      if (!response.ok) throw new Error();
      index = await response.json();
      if (
        index.length !== versions.length ||
        versions.some((v, i) => v !== index[i].version)
      )
        throw new Error();
    } catch {
      root.innerHTML =
        '<p role="status">The comparison is unavailable. You can still download individual editions below.</p>';
      return;
    }
    if (!root.isConnected) return;
    loaded.set(editions, index);
  }
  const options = (list) =>
    list.map((v) => `<option>${esc(v)}</option>`).join("");
  root.innerHTML = `<section class="edition-comparison"><h2>Compare editions</h2>
  <div class="comparison-controls filter-row">
    <label>From<select>${options(versions.slice(0, -1).reverse())}</select></label>
    <label>To<select>${options(versions.slice(1).reverse())}</select></label>
    <button>Download changes CSV</button>
  </div><p role="status" class="comparison-counts"></p>
  <div class="comparison-results"></div>
  <div class="comparison-pages data-pager"><button>← Previous</button><span></span><button>Next →</button></div></section>`;
  const [from, to] = root.querySelectorAll("select");
  const [csv, prev, next] = root.querySelectorAll("button");
  const pages = root.querySelector(".comparison-pages");
  const start = versions.indexOf(p.before),
    end = versions.indexOf(p.after);
  from.value =
    start >= 0 && start < versions.length - 1
      ? p.before
      : end > 0
        ? versions[end - 1]
        : versions.at(-2);
  to.value = end > versions.indexOf(from.value) ? p.after : versions.at(-1);
  let page = Number.isSafeInteger(+p.page) && +p.page > 0 ? +p.page : 1;
  let diff;
  function render() {
    const total = Math.max(1, Math.ceil(diff.rows.length / 5));
    page = Math.min(total, page);
    const state = {
      before: from.value,
      after: to.value,
      page: page > 1 ? page : null,
    };
    const url = pack("releases", state);
    if (location.hash !== url) history.replaceState(null, "", url);
    root.querySelector(".comparison-results").innerHTML = diff.rows
      .slice((page - 1) * 5, page * 5)
      .map((row) => rowHTML(row, state, pack))
      .join("");
    pages.hidden = total < 2;
    pages.querySelector("span").textContent = page + " of " + total;
    prev.disabled = page === 1;
    next.disabled = page === total;
  }
  function compare() {
    diff = compareEditions(index, from.value, to.value);
    csv.disabled = !diff.rows.length;
    const { added, revised, retired, earlier, shared, guidance } = diff;
    const recordCounts =
      added || revised || retired
        ? `${added} added · ${revised} revised · ${retired} retired. `
        : "No incident records changed between these editions. ";
    root.querySelector(".comparison-counts").textContent =
      (guidance
        ? `SafeSG updated customer guidance for ${guidance} ${guidance === 1 ? "record" : "records"}. `
        : "") +
      recordCounts +
      (earlier
        ? `${earlier} of ${shared} shared records moved to an earlier listing year.`
        : "");
    render();
  }
  from.onchange = to.onchange = (e) => {
    const a = versions.indexOf(from.value),
      b = versions.indexOf(to.value);
    if (a >= b) {
      if (e.target === from) to.value = versions[a + 1];
      else from.value = versions[b - 1];
    }
    page = 1;
    compare();
  };
  prev.onclick = () => {
    page--;
    render();
  };
  next.onclick = () => {
    page++;
    render();
  };
  csv.onclick = () =>
    download(
      `safesg-changes-${diff.before}-to-${diff.after}.csv`,
      changesCSV(diff),
    );
  compare();
  if (reader?.url === location.hash) {
    const row = [...root.querySelectorAll(".history-link")].find(
      (a) => a.hash === reader.id,
    );
    row?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: "center" });
  }
}

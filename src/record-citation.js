import { canonicalIncident, origin } from "./pages.js";
import { esc } from "./model.js";

export function editionIncident(r, edition) {
  return `${origin}releases/${encodeURIComponent(edition)}/incidents/${encodeURIComponent(r.id)}`;
}

// The clipboard and its manual fallback both read .citation-text verbatim.
export function recordCitation(r, edition, saved = false) {
  const pinned = editionIncident(r, edition);
  const file = `${origin}releases/${encodeURIComponent(edition)}/incidents.json`;
  const title = /[.!?]$/.test(r.title) ? r.title : r.title + ".";
  return `<details class="explain record-citation" id="record-citation"><summary>Cite this incident</summary>
 <p class="citation-text">SafeSG. ${esc(r.organisation)} · ${esc(title)} ${esc(r.id)}. Research edition ${esc(edition)}. <a rel="license" href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. <a href="${pinned}">${pinned}</a></p>
 <button type="button" class="copy-record">Copy citation</button>
 <span role="status"></span>
 <a class="citation-file" href="${file}">All incidents (JSON) ↓</a>
 ${saved ? "" : `<a hidden class="citation-current" href="${esc(canonicalIncident(r))}">Current record</a>`}
 </details>`;
}

// A fragment is already the app's route. Move within the record without
// replacing its filters, return target or the browser's history entry.
export function jumpToRecordSection(event) {
  // Keep the original URL for no-JS readers, open-in-new-tab and copying.
  const ref = event.target.closest("a.cite[data-source]");
  if (
    ref &&
    !event.defaultPrevented &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey &&
    event.button === 0
  ) {
    const row = ref
      .closest(".detail")
      ?.querySelector("#source-" + ref.dataset.source);
    if (row) {
      event.preventDefault();
      row.focus({ preventScroll: true });
      row.scrollIntoView({ block: "center" });
      return;
    }
  }
  const button = event.target.closest(".record-tools button[aria-controls]");
  if (!button) return;
  const area = button.ownerDocument.getElementById(
    button.getAttribute("aria-controls"),
  );
  if (!area) return;
  if (area.matches("details")) area.open = true;
  const target = area.querySelector("h2, summary");
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: "start" });
}

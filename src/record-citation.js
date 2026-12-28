import {headline,editorial} from "./newsroom.js";
import { canonicalIncident, origin } from "./pages.js";
import { esc } from "./model.js";

export function editionIncident(r, edition) {
  return `${origin}releases/${encodeURIComponent(edition)}/incidents/${encodeURIComponent(r.id)}`;
}

// The clipboard and its manual fallback both read .citation-text verbatim.
export function recordCitation(r, edition, saved = false) {
  const pinned = editionIncident(r, edition);
  const file = `${origin}releases/${encodeURIComponent(edition)}/incidents.json`;
  const text = saved ? r.title : headline(r);
  const title = /[.!?]$/.test(text) ? text : text + ".";
  return `<details class="explain record-citation" id="record-citation"><summary>${saved ? "Cite this incident" : "Share &amp; cite"}</summary>
 ${saved ? "" : '<button type="button" class="copy-link">Copy link</button> <span class="link-result" role="status"></span>'}
 <p class="citation-text">SafeSG. ${esc(r.organisation)} · ${esc(title)} ${esc(r.id)}. Research edition ${esc(edition)}. <a rel="license" href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. <a href="${pinned}">${pinned}</a></p>
 <button type="button" class="copy-record">Copy citation</button>
 <span class="citation-result" role="status"></span>
 <a class="citation-file" href="${file}">All incidents (JSON) ↓</a>
 ${saved ? "" : `<a hidden class="citation-current" href="${esc(canonicalIncident(r))}">Current record</a>`}
 </details>`;
}

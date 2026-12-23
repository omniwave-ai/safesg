import { creditLine } from "./credit.js";
import { relatedNotices } from "./suppliers.js";
import { recordCitation, editionIncident } from "./record-citation.js";
import { noticeDetail, noticeInformation } from "./notices.js";
import { brand } from "./reading.js";
import { audienceLine, incidentIntro } from "./reader-copy.js";
import { scopeLabel } from "./geography.js";
import { profileDetail, assessmentDetail, incidentLead } from "./impact-view.js";
import { chronology, context, sourceTopics } from "./incident-context.js";
import { format, impact, esc } from "./model.js";

function sourceName(s) {
  if (s.url === "https://myrepublic.net/sg/data-breach-faq/")
    return "MyRepublic customer FAQ";
  if (
    s.url ===
    "https://myrepublic.net/sg/disclosure-cybersecurity-attack-and-data-breach/"
  )
    return "MyRepublic statement";
  return s.publisher;
}
export function sourceLink(s, regulatoryURL) {
  const date = s.published
    ? (s.date_basis ? "Updated " : "") + format(s.published)
    : "Publication date unknown";
  const role = s.role || (s.url === regulatoryURL && "Regulatory publication");
  // The filing assigns shareholder contact to Reliance, regulatory notice to Secura.
  const scope =
    s.url ===
      "https://links.sgx.com/1.0.0/corporate-announcements/W071AB7NRLN10DJU/913524_SGL%20Gen%20Annc%20Cybersecurity.pdf" &&
    s.scope ===
      "Secura reports publication of some supplier documents and plans to notify shareholders. The filing does not say which shareholder details appeared publicly."
      ? "The filing confirms that some supplier documents became public. It does not identify which shareholder details appeared publicly."
      : s.scope;
  return `<a href="${esc(s.url)}" rel="noopener noreferrer" target="_blank">${esc(sourceName(s))} ↗</a> · ${date}${role ? " · " + esc(role) : ""}${scope ? '<span class="note">' + esc(scope) + "</span>" : ""}`;
}

// One correction can update several fields. Show its explanation once while
// preserving the citation for each individual change in the saved edition.
function revisionHistory(r, cite) {
  if (!r.revisions?.length) return "";
  const groups = new Map();
  for (const change of [...r.revisions].reverse()) {
    const { edition, reason, source } = change;
    const key = JSON.stringify([edition, reason]);
    if (!groups.has(key))
      groups.set(key, { edition, reason, links: new Map() });
    groups.get(key).links.set(source, cite(source, "Revision"));
  }
  const entries = [...groups.values()].map(
    ({ edition, reason, links }) =>
      `<li><b>Edition ${esc(edition)}</b><br>${esc(reason)}<div class="revision-links">${[...links.values()].join("")}</div></li>`,
  );
  return `<div class="revision-log"><details class="revisions"><summary>Changes to this record (${entries.length})</summary><ul>${entries.join("")}</ul></details></div>`;
}
function sourceDates(r, citation) {
  if (!citation) return "";
  const [version, day, checked] = citation;
  return (
    '<span class="source-dates">In SafeSG by <a href="' +
    esc(editionIncident(r, version)) +
    '" title="Earliest saved citation · ' +
    esc(version) +
    '">' +
    format(day) +
    "</a>" +
    (checked ? " · Source checked " + format(checked) : "") +
    "</span>"
  );
}
export function locationText(locations) {
  // A regulator's undertaking often supplies several different sections.
  // Name the document once, preserving each section's wording.
  const prefix = "PDPC undertaking, ";
  if (locations.length > 1 && locations.every(t => t.startsWith(prefix))) {
    const sections = locations.flatMap(t =>
      t.slice(prefix.length).split(/ and (?=Voluntary Undertaking$|Remedial Actions$)/)
    );
    return prefix + [...new Set(sections)].join(" · ");
  }
  // Merge overlapping paragraph ranges only when every reference follows
  // the same decision format. Preserve each original locator in the export.
  if (locations.length < 2 || !locations.every((t) =>
    /^PDPC decision, paragraphs? \d+(?:–\d+)?(?:, \d+(?:–\d+)?)*$/.test(t)
  )) return locations.join(" · ");
  const ranges = locations.flatMap((t) => [...t.matchAll(/(\d+)(?:–(\d+))?/g)]);
  const merged = [];
  for (const [, first, end] of ranges.sort(
    (a, b) => Number(a[1]) - Number(b[1]),
  )) {
    const last = merged.at(-1);
    if (last && +first <= last[1] + 1)
      last[1] = Math.max(last[1], Number(end || first));
    else merged.push([+first, Number(end || first)]);
  }
  return (
    "PDPC decision, paragraphs " +
    merged.map(([a, b]) => (a === b ? a : a + "–" + b)).join(", ")
  );
}
// Use the register category only. The artwork never infers an attack method
// from a company name, the impact count, or an unverified report.
function caseArt(category) {
  const symbol = {
    "Email disclosure": "mail",
    "Misdirected email": "mail",
    "Data encryption": "lock",
    Ransomware: "lock",
    "Unauthorised access": "key",
    "Database access": "key",
    "Data theft": "out",
    "Public exposure": "globe",
  }[category];
  const icon = {
    mail: '<rect x="-23" y="-16" width="46" height="32" rx="3"/><path d="m-22-14 22 18 22-18"/>',
    lock: '<rect x="-18" y="-3" width="36" height="25" rx="3"/><path d="M-11-3v-8a11 11 0 0 1 22 0v8M0 7v6"/>',
    key: '<circle cx="-9" cy="9" r="12"/><path d="m0 0 20-20M9-9l7 7M16-16l6 6"/>',
    out: '<path d="M2-15h-21v34h34V-2M-3 3l24-24M3-21h18v18"/>',
    globe: '<circle r="22"/><ellipse rx="9" ry="22"/><path d="M-22 0h44"/>',
  }[symbol] || '<circle cx="-5" cy="-5" r="16"/><path d="m7 7 14 14"/>';
  return `<svg class="case-art" aria-hidden="true" viewBox="0 0 260 260" width="260" height="260" fill="none" stroke-linejoin="round">
    <g stroke="#6994e6" stroke-dasharray="3 6"><path d="M18 72h216M18 195h216M57 16v228M193 16v228"/></g>
    <g transform="rotate(-12 130 130)" stroke-width="1.6">
      <path fill="#183f88" stroke="#5a8bf4" d="M35 68h124l19 19v131H35Z"/>
      <path fill="#2156bb" stroke="#80aeff" d="M53 50h124l19 19v131H53Z"/>
      <path fill="#d3e6ff" stroke="#fff" d="M71 32h104l39 39v111H71Z"/>
      <path fill="#6e9fff" stroke="#fff" d="M175 32v39h39Z"/>
      <path stroke="#4e76bd" stroke-width="6" d="M90 59h48M90 80h76M90 97h94M90 114h69M90 146h45"/>
    </g>
    <g transform="translate(188 169)" stroke="#92eaf2" stroke-width="4" stroke-linecap="round">
      <circle r="43" fill="#102343" stroke-width="2"/>${icon}
    </g>
  </svg>`;
}

export function detail(r, edition, records = [], citations = [], note = null) {
  if (note && note.uuid !== r.uuid) note = null;
  const g = r.regulatory;
  const possible =
    r.status === "Reported" && r.profile?.exposure === "Possible exposure";
  const cite = (url, field, showField = false) => {
    const n = r.sources.findIndex((s) => s.url === url);
    const publisher = esc(sourceName(r.sources[n]));
    const text = showField ? `${esc(field)} [${n + 1}]` : `[${n + 1}]`;
    return ` <a class="cite" href="${esc(url)}" data-source="${n + 1}" aria-label="${esc(field)} evidence, source ${n + 1}, ${publisher}" target="_blank" rel="noopener noreferrer">${text}</a>`;
  };
  const audience = audienceLine(r);
  const listed = r.disclosed || g?.published;
  const figuresSource =
    r.figures?.length &&
    r.figures.every((f) => f.source === r.figures[0].source)
      ? r.figures[0].source
      : null;
  const history = new Map();
  const sources = r.sources
    .map((s, i) => {
      const dates = sourceDates(r, citations[i]);
      if (dates) {
        if (!history.has(dates)) history.set(dates, []);
        history.get(dates).push("[" + (i + 1) + "]");
      }
      const locations = [
        ...new Set(
          (note?.facts || [])
            .filter((f) => f.url === s.url)
            .map((f) => f.locator),
        ),
      ];
      const topics =
        s.scope || locations.length
          ? ""
          : sourceTopics(r, s.url);
      return (
        '<li><div id="source-' +
        (i + 1) +
        '" tabindex="-1">' +
        sourceLink(s, g?.publication_url) +
        (topics ? '<span class="note">' + esc(topics) + "</span>" : "") +
        (locations.length
          ? '<span class="note source-location">' +
            esc(locationText(locations)) +
            "</span>"
          : "") +
        "</div></li>"
      );
    })
    .join("");
  return `<div class="case-cover">
 ${caseArt(r.category)}
 <div class="identity" data-status="${esc(r.status)}"><a class=org-link href="#organisations?id=${r.id}" aria-label="View organisation history for ${esc(r.organisation)}">${brand(r)}${esc(r.organisation)} →</a><span>${esc(r.status)}</span>${listed ? `<time datetime="${esc(listed)}">${r.disclosed ? "Disclosed" : g.outcome === "Voluntary undertaking" ? "PDPC undertaking published" : "PDPC decision published"} ${format(listed)}</time>` : ""}</div>
 <h1>${esc(r.title)}</h1>
 ${audience ? `<p class="audience">${esc(audience)}</p>` : ""}
 <p class=lead>${esc(incidentLead(r, incidentIntro(r)))}</p>
 </div>
 <div class="record-tools" role="group" aria-label="Incident tools">
 <button type="button" aria-controls="record-citation">Cite</button>
 <button type="button" class="copy-link">Copy link</button>
 <button type="button" aria-controls="record-evidence">Sources</button>
 <button type="button" aria-controls="record-corrections">Corrections</button>
 <span class="record-id">${esc(r.id)}</span><span class="link-result" role="status"></span>
 </div>
 ${context(r, cite, note)}
 ${profileDetail(r, cite)}
 ${noticeInformation(r, cite)}
 ${noticeDetail(r, cite, edition)}
 ${chronology(r, cite)}
 ${relatedNotices(r, records)}
 <section id="record-evidence"><h2 tabindex="-1">Sources</h2>
 <ol>${sources}</ol>
 ${history.size ? '<details class="source-history"><summary>Source history</summary>' + [...history].map(([dates, refs]) => "<p>" + (refs.length === r.sources.length ? "" : refs.join(" ") + " ") + dates + "</p>").join("") + "</details>" : ""}
 </section>
 <details class="explain research-detail"><summary>Research notes and methodology</summary>
 ${assessmentDetail(r, cite)}
 <dl>${[
   ["Sector", r.sector],
   ["Related services and names", r.related.join(", ")],
   ["Information mentioned", r.information.join(" · ")],
   ["Incident category", r.category],
 ]
   .filter(([k, v]) => v)
   .map(([k, v]) => "<dt>" + k + "</dt><dd>" + esc(v) + "</dd>")
   .join("")}</dl>
 ${r.figures ? `<h2>Figures in the sources${figuresSource ? cite(figuresSource, "Figures") : ""}</h2><dl>${r.figures.map((f) => `<dt>${esc(f.label)}</dt><dd>${esc(impact({ impact: f }))} · ${esc(scopeLabel(f.scope))}${figuresSource ? "" : cite(f.source, f.label)}</dd>`).join("")}</dl>${r.figures.length > 1 && !r.profile.facts.scope_note ? '<p class="note">Check the units and whether the groups overlap before combining figures.</p>' : ""}` : ""}
 ${
   r.assessment
     ? `<h2>What the evidence shows</h2>
 <dl>${[
   ["Actor", r.assessment.actor],
   ["Action", r.assessment.action],
   ["Asset", r.assessment.asset],
   [
     "What was affected",
     possible ? "Possible exposure" : r.assessment.attributes.join(" · "),
   ],
 ]
   .filter(([, v]) => v && v !== "Unknown")
   .map(([k, v]) => "<dt>" + k + "</dt><dd>" + esc(v) + "</dd>")
   .join("")}</dl>
 <p class="note">${possible ? "It remains unclear whether anyone accessed the personal data. " : r.assessment.attributes.includes("Possession") ? "The information was outside the intended controls. Further reading or copying is unconfirmed. " : ""}${r.assessment.attributes.includes("Availability") && !r.assessment.attributes.includes("Confidentiality") ? "Loss of access alone does not establish theft. " : ""}${cite(r.assessment.source, "Incident assessment")}</p>`
     : ""
 }
 </details>
 ${recordCitation(r, edition)}
 <section id="record-corrections"><h2 tabindex="-1"><a href="#contribute?id=${r.id}">Suggest a correction</a></h2>
 ${creditLine(r)}
 ${revisionHistory(r, cite)}
 </section>`;
}

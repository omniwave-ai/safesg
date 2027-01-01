import { pairedReading } from "./paired-reading.js";
import {headline,editorial} from "./newsroom.js";
import { comparisonSection } from "./case-comparison.js";
import { followup } from "./developments.js";
import { caseArt } from "./case-art.js";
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
  const entries = [...groups.values()];
  const line = ({edition,reason,links}) => {
    const text = reason.replace("Independent review is pending.", "Independent review was pending in this edition.");
    return `<li><b>Edition ${esc(edition)}</b><br>${esc(text)}<div class="revision-links">${[...links.values()].join("")}</div></li>`;
  };
  const routine = /^(Added a provisional impact profile|The source does not establish a geographic breakdown|Coded the data types|Recomputed the provisional assessment|Reconciled evidence of access)/;
  const earlier = entries.filter(e => routine.test(e.reason));
  const changes = entries.filter(e => !routine.test(e.reason));
  return `<section class="revisions"><h3>Changes to this record (${entries.length})</h3>
    ${changes.length ? `<ul>${changes.map(line).join("")}</ul>` : ""}
    ${earlier.length ? `<details><summary>Earlier changes by edition</summary><ul>${earlier.map(line).join("")}</ul></details>` : ""}</section>`;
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
  // the same document format. Preserve each original locator in the export.
  const documentName = locations[0]?.split(", ")[0];
  if (locations.length < 2 || !locations.every((t) =>
    t.startsWith(documentName + ", ") &&
    /^(?:PDPC decision|Joint statement), paragraphs? \d+(?:–\d+)?(?:, \d+(?:–\d+)?)*$/.test(t)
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
    documentName + ", paragraphs " +
    merged.map(([a, b]) => (a === b ? a : a + "–" + b)).join(", ")
  );
}
export function detail(r, edition, records = [], citations = [], note = null, marks) {
  if (note && note.uuid !== r.uuid) note = null;
  const historyCount = records.filter((row) => row.organisation === r.organisation).length;
  const historyLabel = historyCount > 1 ? ` · ${historyCount} incidents` : "";
  const g = r.regulatory;
  const possible =
    r.status === "Reported" && r.profile?.exposure === "Possible exposure";
  const cite = (url, field, showField = false) => {
    const n = r.sources.findIndex((s) => s.url === url);
    const publisher = esc(sourceName(r.sources[n]));
    const text = showField ? `${esc(field)} [${n + 1}]` : `[${n + 1}]`;
    return ` <a class="cite" href="${esc(url)}" data-source="${n + 1}" aria-label="${esc(field)} evidence, source ${n + 1}, ${publisher}" target="_blank" rel="noopener noreferrer">${text}</a>`;
  };
  const reader = editorial(r).reader;
  const dates = chronology(r,cite);
  const warning = editorial(r).uncertainty && !/\b(?:may have|might have|could have)\b/i.test(headline(r));
  const references = (ids, field) => ids.map(i=>cite(r.sources[i-1].url,field)).join("");
  const account = reader ? `<section class="case-notes">${reader.sections.map(s=>
    `<h2>${esc(s.heading)}</h2><p>${esc(s.text)}${references(s.refs,s.heading)}</p>`).join("")}</section>`
    : context(r,cite,note);
  const audience = audienceLine(r);
  const notices = relatedNotices(r, records);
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

 <div class="identity"><a class=org-link href="#organisations?id=${r.id}" aria-label="View organisation history for ${esc(r.organisation)}${historyLabel}">${brand(r)}${esc(r.organisation)}${historyLabel} →</a>${listed ? `<time datetime="${esc(listed)}">${r.disclosed ? "Disclosed" : g.outcome === "Voluntary undertaking" ? "PDPC undertaking published" : "PDPC decision published"} ${format(listed)}</time>` : ""}</div>
 ${warning ? '<p class="uncertain">'+esc(editorial(r).uncertainty)+'</p>' : ""}
 <h1>${esc(headline(r))}</h1>
 ${audience ? `<p class="audience">${esc(audience)}</p>` : ""}
 <p class=lead>${esc(editorial(r).lead || incidentLead(r, incidentIntro(r)))}${reader?references(reader.leadRefs,"Lead"):""}</p>
 </div>
 ${followup(r,cite)}
 ${noticeDetail(r, cite, edition, editorial(r).advice)}
 <nav class="case-jumps" aria-label="In this incident"><a href="#affected">Who may be affected</a>${dates.includes("one-date") ? "" : '<a href="#case-dates">Timeline</a>'}<a href="#record-evidence">Sources</a></nav>
 ${profileDetail(r,cite)}
 ${account}
 ${noticeInformation(r, cite)}
 ${dates}
 ${pairedReading(r, records)}
 ${notices}
 <section id="record-evidence"><h2 tabindex="-1">Sources</h2>
 <ol>${sources}</ol>
 </section>
 ${comparisonSection(r, records, notices, marks)}
 <div class="record-tools" role="group" aria-label="Incident tools">
 ${recordCitation(r, edition)}
 <span class="record-id" hidden>${esc(r.id)}</span>
 </div>
 <details class="explain research-detail"><summary>Record history &amp; methods</summary>
 ${history.size ? '<section class="source-history"><h3>Source history</h3>' + [...history].map(([dates, refs]) => "<p>" + (refs.length === r.sources.length ? "" : refs.join(" ") + " ") + dates + "</p>").join("") + "</section>" : ""}
 ${revisionHistory(r, cite)}
 ${assessmentDetail(r, cite)}
 ${reader && note ? `<details><summary>Full research notes</summary>${context(r,cite,note)}</details>`:""}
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
 <section id="record-corrections"><h2 tabindex="-1"><a href="#contribute?id=${r.id}">Suggest a correction</a></h2>
 ${creditLine(r)}
 </section>`;
}

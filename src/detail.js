import { creditLine } from "./credit.js";
import { relatedNotices } from "./suppliers.js";
import { leadRevision, revisionSummary } from "./revision-summary.js";
import { recordCitation } from "./record-citation.js";
import { noticeDetail, noticeInformation } from "./notices.js";
import { brand } from "./reading.js";
import { audienceLine, incidentIntro } from "./reader-copy.js";
import { scopeLabel } from "./geography.js";
import { profileDetail, assessmentDetail } from "./impact-view.js";
import { claims, labels } from "./claims.js";
import { format, impact, esc } from "./model.js";

// These are the uses of a citation on this page. Never infer independent
// confirmation from the order of the links or the number of publishers.
const useLabels = {
  occurred: "the incident date",
  discovered: "detection",
  notified: "individual notices",
  disclosed: "public disclosure",
  notified_pdpc: "notification to the PDPC",
  outcome: "the regulatory outcome",
  impact: "reported figures",
  figure: "reported figures",
  geographic_basis: "geographic scope",
  geographic_comparison: "geographic context",
  sensitivity: "types of information",
  update: "the incident timeline",
  update_reporting: "follow-up reporting",
  observed_effect: "reported effects",
  provider_link: "the service provider",
};
const usesList = new Intl.ListFormat("en-GB");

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
export function sourceLink(s, evidence = [], regulatoryURL) {
  const date = s.published
    ? (s.date_basis ? "Updated " : "") + format(s.published)
    : "Publication date unknown";
  const role = s.role || (s.url === regulatoryURL && "Regulatory publication");
  const uses = new Set(
    evidence
      .filter((c) => c.url === s.url && useLabels[c.key])
      .map((c) => useLabels[c.key]),
  );
  const scope = s.scope || (uses.size && `Cited for ${usesList.format(uses)}.`);
  return `<a href="${esc(s.url)}" rel="noopener noreferrer" target="_blank">${esc(sourceName(s))} ↗</a> · ${date}${role ? " · " + esc(role) : ""}${scope ? '<span class="note">' + esc(scope) + "</span>" : ""}`;
}

// One correction can update several fields. Show its explanation once while
// preserving the citation for each individual change in the saved edition.
function revisionHistory(r, cite) {
  if (!r.revisions?.length) return "";
  const latest = r.revisions.at(-1).edition;
  const lead = leadRevision(r.revisions.filter((c) => c.edition === latest));
  const takeaway = lead
    ? `<p class="latest-change"><strong>What changed</strong> · ${esc(revisionSummary(r.id, lead))}${cite(lead.source, "Revision")}</p>`
    : "";
  const groups = new Map();
  for (const change of [...r.revisions].reverse()) {
    const { edition, reason, field, source } = change;
    const key = JSON.stringify([edition, reason]);
    if (!groups.has(key)) groups.set(key, { edition, reason, links: [] });
    const name =
      labels[field] || field.charAt(0).toUpperCase() + field.slice(1);
    groups.get(key).links.push(cite(source, name, true));
  }
  const entries = [...groups.values()].map(
    ({ edition, reason, links }) =>
      `<li><b>Edition ${esc(edition)}</b><br>${esc(reason)}<div class="revision-links">${links.join("")}</div></li>`,
  );
  return `${takeaway}<details class="revisions"><summary>Changes to this record (${r.revisions.length})</summary><ul>${entries.join("")}</ul></details>`;
}
export function detail(r, edition, records = []) {
  const g = r.regulatory;
  const possible =
    r.status === "Reported" && r.profile?.exposure === "Possible exposure";
  const cite = (url, field, showField = false) => {
    const n = r.sources.findIndex((s) => s.url === url);
    const publisher = esc(sourceName(r.sources[n]));
    const text = showField
      ? `${esc(field)} [${n + 1}]`
      : `[${n + 1}] ${publisher}`;
    return ` <a class="cite" href="${esc(url)}" aria-label="${esc(field)} evidence, source ${n + 1}, ${publisher}" target="_blank" rel="noopener noreferrer">${text} ↗</a>`;
  };
  const audience = audienceLine(r);
  const listed = r.disclosed || g?.published;
  const evidence = claims(r);
  const dates = [
    ...evidence
      .filter((c) => labels[c.key])
      .map((c) => [c.value, labels[c.key] + cite(c.url, labels[c.key])]),
    ...r.updates.map((u) => [
      u.date,
      esc(u.text) +
        cite(u.source, "Update") +
        (u.reporting?.length
          ? '<br><span class="note">Also reported by</span>' +
            u.reporting.map((url) => cite(url, "Follow-up reporting")).join("")
          : ""),
    ]),
  ]
    .filter((x) => x[0])
    .sort(([a], [b]) => a.localeCompare(b));
  return `<div class="identity" data-status="${esc(r.status)}"><a class=org-link href="#organisations?id=${r.id}" aria-label="View organisation history for ${esc(r.organisation)}">${brand(r)}${esc(r.organisation)} →</a><span>${esc(r.status)}</span>${listed ? `<time datetime="${esc(listed)}">${r.disclosed ? "Disclosed" : g.outcome === "Voluntary undertaking" ? "PDPC undertaking published" : "PDPC decision published"} ${format(listed)}</time>` : ""}</div>
 <h1>${esc(r.title)}</h1>
 <div class="record-tools" role="group" aria-label="Incident tools">
 <button type="button" aria-controls="record-citation">Cite</button>
 <button type="button" aria-controls="record-evidence">Evidence</button>
 <button type="button" aria-controls="record-corrections">Corrections</button>
 <button type="button" class="copy-link">Copy link</button><span class="record-id">${esc(r.id)}</span><span class="link-result" role="status"></span>
 </div>
 ${audience ? `<p class="audience">${esc(audience)}</p>` : ""}
 <p class=lead>${esc(incidentIntro(r))}</p>
 ${profileDetail(r, cite)}
 ${noticeInformation(r, cite)}
 ${noticeDetail(r, cite)}
 <section class="notice-evidence"><h2>Timeline</h2>
 ${dates.map(([d, text]) => '<div class=milestone><time datetime="' + esc(d) + '">' + format(d) + (d.includes("T") ? "<small>" + d.slice(11, 16) + " SGT</small>" : "") + "</time><span>" + text + "</span></div>").join("")}
 </section>
 ${relatedNotices(r, records)}
 <section id="record-evidence"><h2 tabindex="-1">Evidence</h2>
 <ol>${r.sources.map((s) => "<li>" + sourceLink(s, evidence, g?.publication_url) + "</li>").join("")}</ol>
 </section>
 ${recordCitation(r, edition)}
 <details class="explain research-detail"><summary>Research details · ${esc(r.id)}</summary>
 ${assessmentDetail(r, cite)}
 <dl>${[
   ["Incident ID", r.id],
   ["Organisation", r.organisation],
   ["Sector", r.sector],
   ["Related services and names", r.related.join(", ")],
   [
     "Reported figure",
     r.impact ? impact(r) : r.figures ? "Separate counts below" : "",
     r.citations.impact,
   ],
   ["Reported figure covers", r.impact && scopeLabel(r.impact.scope)],
   ["Information mentioned", r.information.join(" · ")],
   ["Incident category", r.category],
   [
     "PDPC outcome",
     g &&
       g.outcome +
         " · " +
         format(g.published) +
         (g.penalty_sgd
           ? " · S$" + g.penalty_sgd.toLocaleString("en-SG")
           : g.outcome === "Financial penalty"
             ? " · See linked record for shared amount"
             : ""),
     g?.publication_url,
   ],
 ]
   .filter(([k, v]) => v)
   .map(
     ([k, v, url]) =>
       "<dt>" + k + "</dt><dd>" + esc(v) + (url ? cite(url, k) : "") + "</dd>",
   )
   .join("")}</dl>
 ${r.figures ? `<h2>Figures in the sources</h2><dl>${r.figures.map((f) => `<dt>${esc(f.label)}</dt><dd>${esc(impact({ impact: f }))} · ${esc(scopeLabel(f.scope))}${cite(f.source, f.label)}</dd>`).join("")}</dl>${r.figures.length > 1 && !r.profile.facts.scope_note ? '<p class="note">Check the units and whether the groups overlap before combining figures.</p>' : ""}` : ""}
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
 <p class="note">${possible ? "It remains unclear whether anyone accessed the personal data. " : r.assessment.attributes.includes("Possession") ? "The information was outside the intended controls. Further reading or copying is unconfirmed. " : ""}${r.assessment.attributes.includes("Availability") && !r.assessment.attributes.includes("Confidentiality") ? "Loss of access alone does not establish theft. " : ""}<a href="${esc(r.assessment.source)}" rel="noopener noreferrer" target="_blank">Read the evidence ↗</a></p>`
     : ""
 }
 </details>
 <section id="record-corrections"><h2 tabindex="-1">Corrections</h2>
 ${revisionHistory(r, cite)}
 ${creditLine(r)}
 <p><a href="#contribute?id=${r.id}">Suggest a correction</a> for ${esc(r.id)} with a public source.</p>
 </section>`;
}

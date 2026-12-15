import { noticeDetail } from "./notices.js";
import { brand } from "./reading.js";
import { scopeLabel } from "./geography.js";
import { profileDetail } from "./impact-view.js";
import { claims, labels } from "./claims.js";
import { format, impact, esc } from "./model.js";
export function sourceLink(s) {
  return `<a href="${esc(s.url)}" rel="noopener noreferrer" target="_blank">${esc(s.publisher)} ↗</a> · ${s.date_basis ? "Updated " : ""}${format(s.published)}${s.role ? " · " + esc(s.role) + '<br><span class="note">' + esc(s.scope) + "</span>" : ""}`;
}
export function detail(r) {
  const g = r.regulatory;
  const cite = (url, field) => {
    const n = r.sources.findIndex((s) => s.url === url);
    const publisher = esc(r.sources[n].publisher);
    return ` <a class="cite" href="${esc(url)}" aria-label="${esc(field)} evidence, source ${n + 1}, ${publisher}" target="_blank" rel="noopener noreferrer">[${n + 1}] ${publisher} ↗</a>`;
  };
  const dates = [
    ...claims(r)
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
  return `<div class="k identity">${brand(r)}${r.id} · ${esc(r.sector)} <span>${g ? "PDPC record" : r.status}</span></div>
 <h1>${esc(r.title)}</h1><a class=org-link href="#organisations?id=${r.id}">${esc(r.organisation)} · View organisation history →</a><p class=lead>${esc(r.summary)}</p>
 ${noticeDetail(r, cite)}
 ${profileDetail(r, cite)}
 <dl>${[
   ["Organisation", r.organisation],
   ["Related services and names", r.related.join(", ")],
   [
     "Original reported count",
     r.figures && !r.impact ? "Separate counts below" : impact(r),
     r.citations.impact,
   ],
   ["Reported figure covers", r.impact && scopeLabel(r.impact.scope)],
   ["Information mentioned", r.information.join(" · ") || "Not established"],
   ["Incident category", r.category],
   [
     "PDPC outcome",
     g &&
       g.outcome +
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
 ${r.figures ? `<h2>Figures in the sources</h2><dl>${r.figures.map((f) => `<dt>${esc(f.label)}</dt><dd>${esc(impact({ impact: f }))} · ${esc(scopeLabel(f.scope))}${cite(f.source, f.label)}</dd>`).join("")}</dl><p class="note">These figures describe different groups, units or reporting stages. They may overlap. Do not add them together.</p>` : ""}
 ${
   r.assessment
     ? `<h2>What the evidence shows</h2>
 <dl>${[
   ["Actor", r.assessment.actor],
   ["Action", r.assessment.action],
   ["Asset", r.assessment.asset],
   ["What was affected", r.assessment.attributes.join(" · ")],
 ]
   .map(([k, v]) => "<dt>" + k + "</dt><dd>" + esc(v) + "</dd>")
   .join("")}</dl>
 <p class="note">${r.assessment.attributes.includes("Possession") ? "The information was outside the intended controls. Further reading or copying is unconfirmed. " : ""}${r.assessment.attributes.includes("Availability") && !r.assessment.attributes.includes("Confidentiality") ? "Loss of access is documented. This classification makes no claim of theft. " : ""}<a href="${esc(r.assessment.source)}" rel="noopener noreferrer" target="_blank">Read the evidence ↗</a></p>`
     : ""
 }
 <h2>What happened when</h2>
 ${dates.map(([d, text]) => "<div class=milestone><time>" + format(d) + (d.includes("T") ? "<small>" + d.slice(11, 16) + " SGT</small>" : "") + "</time><span>" + text + "</span></div>").join("")}
 <p class=note>${r.disclosed ? "The incident or private notice may predate public disclosure." : "No separate public disclosure date has been verified. This record appears in the PDPC view only."}</p>
 <h2>Evidence</h2><ol>${r.sources.map((s) => "<li>" + sourceLink(s) + "</li>").join("")}</ol>
 ${r.revisions ? `<details class="revisions"><summary>Changes to this record (${r.revisions.length})</summary><ul>${r.revisions.map((c) => `<li>Edition ${esc(c.edition)} · ${esc(labels[c.field] || c.field)}<br>${esc(c.reason)}${cite(c.source, c.field)}</li>`).join("")}</ul></details>` : ""}`;
}

import { comparisons } from "./case-comparison.js";
import { widerPicture } from "./pathways.js";
import {profileSummary} from "./developments.js";
import {headline,editorial} from "./newsroom.js";
import {
  esc,
  format,
  impact,
  compactName,
  providerNames,
  serviceNames,
  listingDate,
} from "./model.js";
import { incidentIntro } from "./reader-copy.js";
import { timelineScore as level } from "./harm-label.js";
import { brand, rankedCount } from "./reading.js";
import { claims, labels } from "./claims.js";
import { scopeLabel } from "./geography.js";
import { canonicalOrganisation } from "./pages.js";

const evidence = (url, text) =>
  `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(text)} ↗</a>`;
export const stamp = (r) =>
  (r.disclosed ? "Disclosed " : "PDPC publication ") + format(listingDate(r));

// Only names, linked providers and identifiers belong in the name directory.
// A reference in the summary does not establish an organisational relationship.
export function matchNames(rows, term) {
  const key = compactName(term);
  const matches = (x) => compactName(x).includes(key);
  if (!key || matches(rows[0].organisation)) return { direct: true };
  const byId = rows.find((r) => matches(r.id));
  if (byId) return { direct: true, row: byId };
  // A supplier often appears among the related names as well.
  for (const row of rows) {
    const name = providerNames(row).find(matches);
    if (name) return { label: "Service provider", name, row };
  }
  for (const row of rows) {
    const name = [...row.related, ...serviceNames(row)].find(matches);
    if (name) return { label: "Related name", name, row };
  }
  return null;
}
export function historyPage(
  groups,
  rows,
  { edition, back, incident, organisation, marks, standalone = false },
) {
  const first = rows[0],
    name = first.organisation;
  const link = (n) =>
    groups.has(n) && n !== name
      ? `<a href="${esc(organisation(groups.get(n)[0]))}">${esc(n)} →</a>`
      : esc(n);
  const records = Array.from(groups.values()).flat();
  const peer = comparisons(first, records).find(
    (x) => x.organisation !== name && x.sector === first.sector,
  );
  const providers = new Set(rows.flatMap(providerNames));
  const related = [...new Set(rows.flatMap((r) => r.related))].filter(
    (n) => n !== name && !providers.has(n),
  );
  const url = canonicalOrganisation(name);
  const inbound = [...groups].filter(
    ([n, items]) =>
      n !== name &&
      items.some(
        (r) => r.related.includes(name) || providerNames(r).includes(name),
      ),
  );
  return `<a class=return href="${esc(back)}">← All organisations</a>
 <h1 class=organisation-title>${brand(first, { library: marks, eager: true })}<span>${esc(name)}</span></h1>
 <p>${rows.length} incident${rows.length === 1 ? "" : "s"} · ${standalone ? esc(first.sector) : `<a href="${url}">Permanent link ↗</a>`}</p>
 ${related.length ? `<p class="note org-aliases">Related names · ${related.map(link).join(", ")}</p>` : ""}
 ${profileSummary(rows)}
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
     const suppliers = (r.profile.facts.suppliers || []).filter(
       (x) => x.provider !== name && !x.provider.includes("(unnamed)"),
     );
     const days = new Map();
     for (const e of events) {
       if (!days.has(e.date)) days.set(e.date, []);
       days.get(e.date).push(evidence(e.source, e.text));
     }
     const amount = r.impact
       ? evidence(r.citations.impact, impact(r)) +
         " · " +
         esc(scopeLabel(r.impact.scope))
       : r.profile.scale.people ? esc(rankedCount(r)) : "";
     return `<section class=org-history id="case-${r.id}"><div class=k>${r.id} · ${stamp(r)}</div>
   <h2><a class=history-link href="${esc(incident(r))}">${esc(headline(r))} →</a></h2>
   <p>${esc(editorial(r).deck || incidentIntro(r))}</p>
   <p class=note>${amount ? amount+" · " : ""}${level(r) ? "Potential harm · " + esc(level(r))+" · " : ""}<span class=source-count>${r.sources.length} source${r.sources.length === 1 ? "" : "s"}</span></p>
   ${suppliers.map((x) => `<p class=note>Service provider · ${link(x.provider)} · ${evidence(x.source, x.service)}</p>`).join("")}
   ${r.regulatory?`<p class="ruling">${evidence(r.regulatory.publication_url,"PDPC · "+format(r.regulatory.published))} · ${esc(editorial(r).decision || r.regulatory.outcome)}</p>`:""}
   <details class="events-fold"><summary>Dates and sources</summary>
   ${Array.from(days, ([date, lines]) => `<div class=history-event><time datetime="${esc(date)}">${format(date)}</time><span>${lines.join("<br>")}</span></div>`).join("")}</details></section>`;
   })
   .join("")}
 ${inbound.length ? `<section class=org-mentions><h2>Mentioned in other histories</h2><p class=note>These references are separate from the incident count above.</p><p>${inbound.map(([n]) => link(n)).join(" · ")}</p></section>` : ""}
 ${widerPicture(first, records, peer && {record: peer, href: incident(peer)})}`;
}

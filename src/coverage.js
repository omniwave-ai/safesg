import { harmCoverage } from "./harm-label.js";
import { currentService } from "./service-findings.js";
import cards from "./disruption.json" with { type: "json" };
import { editorial } from "./newsroom.js";

export function service(r) {
  const card = cards[r.id];
  return r.sources && currentService(r, editorial(r).reader, card) ? card : null;
}

export function coverage(records) {
  const counts = { full: 0, partial: 0, none: 0, service: 0 };
  for (const r of records) {
    if (r.status !== "Confirmed") continue;
    const level = harmCoverage(r);
    counts[level === "single" || level === "all" ? "full" : level]++;
    if (service(r)) counts.service++;
  }
  return counts;
}

export function breakdown({ full, partial, none, service }) {
  const n = full + partial + none;
  if (!n) return "";
  return `<details class="coverage-note"><summary>Harm ratings for ${full + partial} of ${n} confirmed incidents</summary>
    <p>We could rate every affected group in ${full} incidents and some groups in ${partial}. In ${none}, the evidence was too limited to rate anyone’s exposure.</p>
    <p>We assessed service disruption and recovery separately in ${service} of these incidents. Losing access to records alone tells us little about who else could see them.</p></details>`;
}

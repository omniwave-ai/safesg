import cards from "../data/advisories.json" with { type: "json" };
import { esc, format } from "./model.js";

export const singaporeDay = (now = Date.now()) =>
  new Date(now + 8 * 3600000).toISOString().slice(0, 10);
export function activeGuidance(day = singaporeDay()) {
  return cards.filter((c) => c.reviewed <= day && day <= c.until);
}
function advice(c, compact) {
  const source =
    '<a href="' +
    esc(c.source) +
    '" target="_blank" rel="noopener noreferrer">' +
    esc(c.publisher) +
    " ↗</a>";
  const record = c.incident
    ? '<a href="#' + esc(c.incident) + '">View incident →</a>'
    : "";
  return (
    '<details class="safety-note' +
    (compact ? " compact" : "") +
    '" data-until="' +
    esc(c.until) +
    '"><summary><span><b>' +
    esc(c.audience) +
    "</b> · " +
    esc(c.headline) +
    "</span></summary><div><p>" +
    esc(c.action) +
    "</p><small>" +
    source +
    " · " +
    format(c.published) +
    " · Review by " +
    format(c.until, false) +
    "</small>" +
    record +
    "</div></details>"
  );
}
export function featuredGuidance(day) {
  const card = activeGuidance(day).find((c) => c.featured);
  return card ? advice(card, true) : "";
}
export function guidanceList(day) {
  return (
    '<section class="guidance-list"><h2>Security advisories</h2>' +
    activeGuidance(day)
      .map((c) => advice(c, false))
      .join("") +
    '<div class="guidance-links"><a href="https://www.csa.gov.sg/alerts-and-advisories/advisories/">CSA advisories ↗</a><a href="https://www.csa.gov.sg/alerts-and-advisories/alerts/">Technical alerts ↗</a></div></section>'
  );
}

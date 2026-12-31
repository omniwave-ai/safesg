import cards from "../data/advisories.json" with { type: "json" };
import { esc, format } from "./model.js";

export const singaporeDay = (now = Date.now()) =>
  new Date(now + 8 * 3600000).toISOString().slice(0, 10);
export function activeGuidance(day = singaporeDay()) {
  return cards.filter((c) => c.reviewed <= day && day <= c.until);
}
function advice(c) {
  const source =
    '<a href="' +
    esc(c.source) +
    '" target="_blank" rel="noopener noreferrer">' +
    esc(c.publisher) +
    " ↗</a>";
  const record = c.incident
    ? '<a href="#' + esc(c.incident) + '?from=notices">View incident →</a>'
    : "";
  return (
    '<details class="safety-note" data-until="' +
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
    "</small>" +
    record +
    "</div></details>"
  );
}
const groupOf = c => c.preliminary ? "preliminary" : c.incident ? "customer" : "technical";
const headings = {customer:"Customer alerts", preliminary:"Preliminary reports", technical:"Security advisories"};
export function guidanceList(day, type, query = "") {
  const q = query.toLowerCase();
  return (type ? [type] : Object.keys(headings)).map(group => {
    const cards = activeGuidance(day).filter(c => groupOf(c) === group &&
      [c.audience, c.headline, c.publisher, c.incident || ""].some(value => value.toLowerCase().includes(q)))
      .sort((a, b) => b.published.localeCompare(a.published));
    const links = group === "technical" && !q ?
      '<div class="guidance-links"><a href="https://www.csa.gov.sg/alerts-and-advisories/advisories/">CSA advisories ↗</a><a href="https://www.csa.gov.sg/alerts-and-advisories/alerts/">Technical alerts ↗</a></div>' : "";
    if (!cards.length && !links) return "";
    return '<section class="guidance-list"><h2>' + headings[group] + '</h2>' +
      cards.map(advice).join("") + links + '</section>';
  }).join("");
}

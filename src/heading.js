import { esc, format } from "./model.js";
import { brand } from "./reading.js";

// The first response and the interactive timeline share the same heading and updates.
export function heading(records, end, latest, patterns = false, library) {
  return `<section class=intro><div class=k>Independent public register <span>Research edition</span></div>
 <h1>${patterns ? "Patterns in the data" : "Singapore’s breach timeline"}</h1>
 <p>${patterns ? "Explore what was affected and how long it took for incidents to become public. Open a bar to read the records behind it." : 'Check what was exposed. <a href="#notices">Advice &amp; notices →</a>'}</p>
 <div class=byline><span>${records.length} recorded incidents · Through ${end}</span><a href="#sources">How we count</a> <a href="#archive">PDPC index ↗</a></div>
 ${patterns ? '<div class="byline"><a href="#impact">Explore all ' + records.length + ' impact profiles →</a><a href="#notices">Compare notices →</a></div>' : ""}
 ${library ? '<div class="first-load"><a href="read.html#register">Browse the full register →</a><a href="read.html#data">Open data</a></div>' : ""}
 ${!patterns && latest.length ? `<div class="followups" role="region" aria-label="Recent updates">${latest.map(({ record: r, text, date }) => `<a href="#${r.id}">${brand(r, { eager: true, library })}<span><b>${format(date, false)} update</b> · ${esc(text.split(/(?<=\.) /)[0])} <span aria-hidden="true">→</span></span></a>`).join("")}</div>` : ""}</section>`;
}

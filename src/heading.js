import { featuredGuidance } from "./advisories.js";
import { esc, format, dayOf, impact, fourWeeks } from "./model.js";
import { brand, activity, caption, rankedCount } from "./reading.js";
import { reviews } from "./notices.js";

// The first response and the interactive timeline share the same heading and updates.
export function heading(records, end, latest, patterns = false, library) {
  return `<section class=intro><div class=k>Independent public register <span>Research edition</span></div>
 <h1>${patterns ? "Patterns in the data" : "Singapore’s breach timeline"}</h1>
 <p>${patterns ? "Explore what was affected and how long it took for incidents to become public. Open a bar to read the records behind it." : 'Check what was exposed. <a href="#notices">Advice &amp; notices →</a>'}</p>
 <div class=byline><span>${records.length} recorded incidents · Through ${end}</span><a href="#sources">How we count</a> <a href="#archive">PDPC index ↗</a>${library ? '<a class="jump-list" href="read.html#register">All incidents →</a>' : ""}</div>
 ${patterns ? '<div class="byline"><a href="#impact">Explore all ' + records.length + ' impact profiles →</a><a href="#notices">Compare notices →</a></div>' : ""}
 ${library ? '<div class="first-load"><a href="read.html#register">Browse the full register →</a><a href="read.html#data">Open data</a></div>' : ""}
 ${patterns ? "" : featuredGuidance()}
 ${!patterns && latest.length ? `<div class="followups" role="region" aria-label="Recent updates">${latest.map(({ record: r, text, date, label }) => `<a href="#${r.id}" data-day="${date}">${brand(r, { eager: true, library })}<span><b>${format(date, false)}${label ? " " + label : ""}</b> · ${esc(text)} <span aria-hidden="true">→</span></span></a>`).join("")}</div>` : ""}</section>`;
}

export function story(
  r,
  {
    mode = "listed",
    sort = "newest",
    period = fourWeeks,
    library,
    eager = false,
  },
) {
  const d = dayOf(r, mode),
    pdpc = mode === "pdpc",
    listed = mode === "listed",
    byMonth = sort === "newest" || sort === "oldest";
  const number = (n, unit) => n + " " + unit + (n === 1 ? "" : "s");
  const tag = pdpc ? r.regulatory.outcome : r.status;
  const hour = !byMonth
    ? d.slice(0, 4)
    : (listed || mode === "news") && r.disclosed?.includes("T")
      ? r.disclosed.slice(11, 16) + " SGT"
      : "";
  const changed = activity(r, mode);
  const status = reviews[r.id]?.stage;
  const hint =
    changed > d
      ? "Updated " +
        format(changed, !period || changed.slice(0, 4) !== d.slice(0, 4))
      : r.notified
        ? "Notice " +
          format(
            r.notified,
            !period || r.notified.slice(0, 4) !== d.slice(0, 4),
          )
        : status;
  const amount =
    sort === "largest" && r.profile.scale.people
      ? rankedCount(r)
      : r.impact
        ? impact(r)
        : "";
  const meta = [
    listed && !r.disclosed ? "PDPC publication" : "",
    r.sector,
    amount,
    hint || number(r.sourceCount ?? r.sources.length, "source"),
  ].filter(Boolean);
  return `<time datetime="${d}">${format(d, false)}<small>${hour}</small></time>
      <span class=story>${brand(r, { eager, library })}
        <span class=story-head><strong>${esc(r.organisation)}</strong>
        <span class="tag ${(pdpc ? tag !== "Voluntary undertaking" : tag === "Reported") ? "pending" : ""}">${esc(tag)}</span></span>
        <span class=story-title>${esc(caption(r))}</span>
        <span class=meta>${meta.map((v) => `<span>${esc(v)}</span>`).join("")}</span>
      </span>ICON_ChevronRight`;
}

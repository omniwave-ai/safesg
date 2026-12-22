import {
  esc,
  format,
  dayOf,
  impact,
  fourWeeks,
  timelineWording,
} from "./model.js";
import {
  brand,
  activity,
  caption,
  rankedCount,
  marketFigures,
  recentDays,
} from "./reading.js";
import { disclosureCount } from "./recent.js";
import { levelKey, timelineScore } from "./harm-label.js";
import { origin, personalHarmPath } from "./pages.js";

// Permanent links also work before the app starts and when copied or opened in a new tab.
export const incidentPath = (r) => "/incidents/" + r.id;

function recentItem({ record: r, date }, library, hosted) {
  const label = timelineWording(r)?.recent || caption(r);
  const level = timelineScore(r);
  return `<a href="${hosted ? incidentPath(r) : "#" + r.id}" data-day="${date}">
    ${brand(r, { eager: true, library })}
    <time datetime="${date}">${format(date, false)}</time>
    <b class="recent-name">${esc(r.organisation)}</b>
    <span class="recent-effect">${esc(label)}</span>
    <span class="recent-status" data-status="${esc(r.status)}">${esc(r.status)}</span>
    ${level ? `<span class="recent-rating" data-level="${level.includes(" to ") ? "range" : levelKey(level)}"><span>Potential harm</span> ${esc(level)}</span>` : ""}
    <span class="recent-arrow" aria-hidden="true">→</span>
  </a>`;
}

export function heading(
  _records,
  _end,
  latest,
  patterns = false,
  library,
  hosted = !!library,
) {
  return `<section class=intro>
 <h1>${patterns ? "Patterns in the data" : "Singapore data breaches"}</h1>
 <p class="overview">${patterns ? "Explore public disclosures, incident dates and PDPC publications." : `SafeSG is an open register of incidents linked to Singapore. <a href="${hosted ? "/guide" : "#guide"}">What to do after a breach →</a>`}</p>
 ${!patterns && latest.length ? `<div class="followups" role="region" aria-labelledby="recent-heading"><div class="recent-head"><h2 id="recent-heading"><span class="disclosure-count">${disclosureCount(latest.length)}</span> in the past ${recentDays} days</h2><button id="density" type="button" aria-expanded="false" hidden>Expand</button></div><div class="digest-columns" aria-hidden="true"><span>Disclosed</span><span>Organisation</span><span>What was disclosed</span><span>Status</span><span>Potential harm</span></div>${latest.map((item) => recentItem(item, library, hosted)).join("")}</div>` : ""}
 ${patterns ? "" : `<p class="rating-key">Potential harm depends on which personal details were exposed. <a href="${origin + personalHarmPath}">How we rate harm →</a></p>`}
 </section>`;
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
  const level = timelineScore(r);
  const hint =
    changed > d
      ? "Updated " +
        format(changed, !period || changed.slice(0, 4) !== d.slice(0, 4))
      : r.notified
        ? "Notices began " +
          format(
            r.notified,
            !period || r.notified.slice(0, 4) !== d.slice(0, 4),
          )
        : "";
  const markets = marketFigures(r);
  const figure =
    sort === "largest" && r.profile.scale.people
      ? rankedCount(r)
      : r.impact?.qualifier === "possibly about" && r.impact.unit === "people"
        ? `About ${r.impact.value.toLocaleString("en-SG")} people may be affected`
        : r.impact
          ? impact(r)
          : "";
  const meta = [
    listed && !r.disclosed ? "PDPC publication" : "",
    r.sector,
    ...(markets.length ? markets.map((m) => m.text) : [figure]),
    level && "Potential harm · " + level,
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

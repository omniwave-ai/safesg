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
import { recentSummary } from "./recent.js";
import { harmLabel } from "./harm-label.js";
import { origin, personalHarmPath } from "./pages.js";
import { reviews } from "./notices.js";

export function registerSize(n, end) {
  return `<span class="register-size">${n} records in the register · ${esc(end)}</span>`;
}

// Permanent links also work before the app starts and when copied or opened in a new tab.
export const incidentPath = (r) => "/incidents/" + r.id;

function recentItem({ record: r, date }, library, hosted) {
  const label = timelineWording(r)?.recent || caption(r);
  const level = harmLabel(r);
  return `<a href="${hosted ? incidentPath(r) : "#" + r.id}" data-day="${date}" data-status="${esc(r.status)}">
    ${brand(r, { eager: true, library })}
    <span class="recent-copy"><span class="recent-line"><b>${esc(r.organisation)}</b><time datetime="${date}">${format(date, false)}</time></span>
      <span class="recent-effect">${esc(label)}</span></span>
    <span class="recent-rating"><span>Potential harm</span> ${esc(level)}</span>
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
  const summary = recentSummary(latest.map((x) => x.record.status));
  return `<section class=intro>
 <h1>${patterns ? "Patterns in the data" : "Data breaches linked to Singapore"}</h1>
 <p class="overview">${patterns ? "Explore public disclosures, incident dates and PDPC publications." : `SafeSG is an open register. Check the sources or suggest a correction. <a href="${hosted ? "/guide" : "#guide"}">What to do after a breach →</a>`}</p>
 ${!patterns && latest.length ? `<div class="followups" role="region" aria-labelledby="recent-heading"><div class="recent-head"><h2 id="recent-heading">Disclosed in the past ${recentDays} days</h2><span class="recent-summary">${summary}</span></div>${latest.map((item) => recentItem(item, library, hosted)).join("")}</div>` : ""}
 ${patterns ? "" : `<p class="rating-key">These provisional ratings describe potential harm to one person. <a href="${origin + personalHarmPath}">Explore the 1–100 scoring pilot →</a></p>`}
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
  const status = reviews[r.id]?.stage;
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
        : status;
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
    "Potential harm · " + harmLabel(r),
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

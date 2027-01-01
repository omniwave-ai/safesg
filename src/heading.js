import { tickerMarkup } from "./ticker.js";
import { developments } from "./developments.js";
import { headline, editorial } from "./newsroom.js";
import { esc, format, dayOf, impact, fourWeeks } from "./model.js";
import { brand, activity, rankedCount, marketFigures } from "./reading.js";

import { harmSummary } from "./harm-label.js";

// Permanent links also work before the app starts and when copied or opened in a new tab.
export const incidentPath = (r) => "/incidents/" + r.id;

export function heading(
  _records,
  _end,
  latest,
  patterns = false,
  library,
  hosted = !!library,
  starter = false,
) {
  return `<section class=intro>
 <h1>${patterns ? "Patterns in the data" : "Singapore data breaches"}</h1>
 <p class="overview">${patterns ? "Explore public disclosures, incident dates and PDPC publications." : `Search ${_records.length.toLocaleString("en-SG")} cases drawn from public reports and PDPC decisions. See who may be affected. <a href="${hosted ? "/guide" : "#guide"}">Breach guide →</a>`}</p>
 ${patterns ? "" : `<aside class="recent-ticker" aria-label="Events in the last three days"${latest.length ? "" : " hidden"}>${tickerMarkup(latest, hosted)}</aside>`}
 </section>${patterns?"":developments(_records,hosted,library,starter)}`;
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

  const reported = r.status === "Reported";
  const tag = pdpc ? r.regulatory.outcome : "";
  // Chronological lists already group dates by month and year.
  const year = byMonth ? "" : `<small>${d.slice(0, 4)}</small>`;
  const changed = activity(r, mode);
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
  const { deck = reported ? r.summary : "", uncertainty } = editorial(r);
  const rating = harmSummary(r);
  const meta = [
    listed && !r.disclosed ? "PDPC publication" : "",
    r.sector,
    uncertainty,
    ...(markets.length
      ? markets.map((m) => m.text)
      : figure &&
          !headline(r).includes(
            r.impact?.value?.toLocaleString("en-SG") || figure,
          ) &&
          !headline(r).includes("million")
        ? [figure]
        : []),
    !reported && rating.band && !rating.qualifier
      ? "Potential harm · " + rating.band
      : "",
    hint,
  ].filter(Boolean);
  return `<time datetime="${d}">${format(d, false)}${year}</time>
  <span class="story newsroom">${brand(r, { eager, library })}
  <span class=story-head><strong>${esc(headline(r))}</strong>${tag ? '<span class="tag">' + esc(tag) + "</span>" : ""}</span>
  ${deck ? "<span class=story-title>" + esc(deck) + "</span>" : ""}
  <span class=meta>${meta.map((v) => "<span" + (v === uncertainty ? ' class="uncertain"' : "") + ">" + esc(v) + "</span>").join("")}</span></span>ICON_ChevronRight`;
}

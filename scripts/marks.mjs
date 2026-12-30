import { anchor } from "./archive-mark.mjs";
import { needsMarkReview } from "./verify-marks.mjs";
import { markFor } from "../src/marks.js";
import { records, release } from "./load.mjs";
import reviews from "../src/mark-reviews.json" with { type: "json" };
import icons from "../src/brands.json" with { type: "json" };
import { tableCSV, shift } from "../src/model.js";

// A local, reproducible worklist. Never look up site visitors' searches remotely.
const remaining = new Map();
for (const r of records) {
  if (markFor(icons, r.organisation, r.id)) continue;
  const date = r.disclosed?.slice(0, 10);
  const priority =
    date && date >= shift(release.through, -364) ? 0 : date ? 1 : 2;
  const entry = remaining.get(r.organisation) || {
    priority,
    ids: [],
    anchors: [],
    related: new Set(),
    date: "",
  };
  entry.priority = Math.min(priority, entry.priority);
  entry.ids.push(r.id);
  entry.anchors.push(r.id + " " + anchor(r));
  for (const name of r.related) entry.related.add(name);
  if (date && date > entry.date) entry.date = date;
  remaining.set(r.organisation, entry);
}
const entries = [...remaining].sort(
  ([an, a], [bn, b]) =>
    Number(needsMarkReview(reviews[bn], b.ids)) -
      Number(needsMarkReview(reviews[an], a.ids)) ||
    a.priority - b.priority ||
    b.date.localeCompare(a.date) ||
    an.localeCompare(bn),
);
process.stdout.write(
  tableCSV([
    [
      "organisation",
      "incident_ids",
      "related_names",
      "latest_disclosure",
      "review_group",
      "reviewed",
      "reason",
      "needs_review",
      "archive_search_dates",
      "pending_since",
    ],
    ...entries.map(([name, r]) => [
      name,
      r.ids.join(" | "),
      [...r.related].join(" | "),
      r.date,
      ["Last 365 days", "Earlier disclosures", "PDPC only"][r.priority],
      reviews[name]?.reviewed || "",
      reviews[name]?.reason || "",
      needsMarkReview(reviews[name], r.ids) ? "yes" : "no",
      r.anchors.join(" | "),
      reviews[name]?.pending_since || "",
    ]),
  ]),
);

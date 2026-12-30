// Only the published assessment for this edition reaches the browser. Source
// indices refer to the containing record's own ordered list of citations.
export const harmVersion = "0.2";
const missing = "Insufficient information";
let index = Object.create(null);
export function installHarm(rows) {
  index = Object.assign(Object.create(null), rows);
}
export function scoreBand(n) {
  if (!Number.isInteger(n) || n < 1 || n > 100) return null;
  return n < 38
    ? "Limited"
    : n < 63
      ? "Moderate"
      : n < 88
        ? "High"
        : "Very high";
}
export const gaps = {
  exposure: "The sources don’t confirm who had access to these details.",
  disruption:
    "The records were unavailable or changed. The sources do not establish that anyone saw them.",
  details:
    "The sources don’t say which details appeared together or how they identified someone.",
  scope: "The sources don’t give enough detail about this group’s exposure.",
};
export function gapFor(r, group) {
  return index[r.id]?.find(([name]) => name === group)?.[3];
}
export function harmGroups(r) {
  return (index[r.id] || []).map(([group, score, refs, gap]) => ({
    group,
    score,
    band: scoreBand(score),
    reason: gaps[gap] || null,
    urls: refs.map((i) => r.sources?.[i]?.url).filter(Boolean),
  }));
}
export function harmCoverage(r) {
  const groups = index[r.id] || [];
  const n = groups.filter(([, score]) => score != null).length;
  if (!n) return "none";
  return groups.length === 1
    ? "single"
    : n === groups.length
      ? "all"
      : "partial";
}
export function scoreLabel(score) {
  const band = scoreBand(score);
  return band ? band + " · " + score + "/100" : missing;
}
export function harmLabel(r) {
  const groups = index[r.id] || [];
  const values = groups.map(([, n]) => n).filter((n) => n != null);
  if (!values.length) return missing;
  if (groups.length === 1) return scoreLabel(values[0]);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const score = low === high ? scoreLabel(low) : low + "–" + high + "/100";
  return values.length < groups.length ? score + " (some people only)" : score;
}

// The incident view can share a rating only when it covers every group.
export function timelineScore(r) {
  const { band, qualifier } = harmSummary(r);
  return qualifier ? "" : band;
}

export function harmSummary(r) {
  const groups = index[r.id] || [];
  const scores = groups.map(([, n]) => n).filter(scoreBand);
  if (!scores.length) return { band: "", qualifier: "", label: null };
  const low = scoreBand(Math.min(...scores));
  const high = scoreBand(Math.max(...scores));
  const band = low === high ? low : low + " to " + high.toLowerCase();
  const qualifier =
    scores.length < groups.length
      ? `(${scores.length} of ${groups.length} groups rated)`
      : "";
  return { band, qualifier, label: qualifier ? band + " " + qualifier : band };
}

export function levelKey(label) {
  return label ? label.split(" to ")[0].toLowerCase().replace(" ", "-") : "";
}

// Shared by the static pages, interactive register, validation and evidence CSV.
export const labels = {
  occurred: "Incident began",
  discovered: "Incident detected",
  notified: "Individual notices began",
  disclosed: "First known public disclosure",
  notified_pdpc: "PDPC notified",
  published: "PDPC published the outcome",
};
export function claims(r) {
  const rows = [];
  for (const s of r.sources || []) {
    if (s.role === "Supporting document")
      rows.push({ key: "supporting_document", value: s.scope, url: s.url });
  }
  for (const key of [
    "occurred",
    "discovered",
    "notified",
    "disclosed",
    "impact",
  ]) {
    if (r[key] == null) continue;
    rows.push({
      key,
      value: key === "impact" ? r.impact.value : r[key],
      url: r.citations[key],
    });
  }
  if (r.regulatory)
    for (const key of [
      "notified_pdpc",
      "published",
      "outcome",
      "penalty_sgd",
    ]) {
      if (r.regulatory[key] != null)
        rows.push({
          key,
          value: r.regulatory[key],
          url: r.citations[key] ?? r.regulatory.publication_url,
        });
    }
  for (const key of ["actor", "action", "asset", "attributes"]) {
    rows.push({
      key,
      value: [r.assessment[key]].flat().join(" | "),
      url: r.assessment.source,
    });
  }
  for (const amount of r.figures || [])
    rows.push({
      key: "figure",
      value: amount.value,
      url: amount.source,
      amount,
    });
  for (const u of r.updates) {
    rows.push({ key: "update", value: u.text, day: u.date, url: u.source });
    for (const url of u.reporting || [])
      rows.push({ key: "update_reporting", value: u.text, day: u.date, url });
  }
  const g = r.geography;
  if (g) {
    if (g.population_group)
      rows.push({
        key: "population_group",
        value: g.population_group,
        url: r.profile.scale.source,
      });
    rows.push({ key: "geographic_basis", value: g.basis, url: g.source });
    for (const c of g.comparisons)
      rows.push({
        key: "geographic_comparison",
        value: c.relation + " · " + c.note,
        url: c.source,
      });
  }
  const p = r.profile;
  if (p) {
    rows.push({ key: "exposure", value: p.exposure, url: p.source });
    rows.push({ key: "exposure_evidence", value: p.confidence, url: p.source });
    if (p.scale.source)
      rows.push({
        key: "people_band",
        value: p.scale.band,
        url: p.scale.source,
      });
    if (p.facts.scope_note)
      rows.push({
        key: "scope_note",
        value: p.facts.scope_note.label,
        url: p.facts.scope_note.source,
      });
    if (p.facts.people)
      rows.push({
        key: "confirmed_group",
        value: p.facts.people.value + " · " + p.facts.people.label,
        url: p.facts.people.source,
        amount: { ...p.facts.people, unit: "people", qualifier: "exact" },
      });
    if (p.information_source)
      rows.push({
        key: "sensitivity",
        value: p.groups.join(" | "),
        url: p.information_source,
      });
    for (const url of new Set([p.source, p.information_source].filter(Boolean)))
      rows.push({ key: "legacy_profile_rating", value: p.severity, url });
    for (const x of p.facts.consequences || [])
      rows.push({ key: "observed_effect", value: x.label, url: x.source });
    for (const x of p.facts.suppliers || [])
      rows.push({
        key: "provider_link",
        value: x.provider + " → " + x.service,
        url: x.source,
      });
  }
  return rows;
}

export const intervals = [
  ["discovered", "disclosed", "Detection to public disclosure"],
  ["discovered", "notified", "Detection to individual notice"],
  ["occurred", "discovered", "Incident to detection"],
  ["notified_pdpc", "published", "PDPC notification to publication"],
  ["disclosed", "published", "Public disclosure to PDPC publication"],
];
export function timings(list, index) {
  const [from, to] = intervals[index];
  const measured = [];
  let earlier = 0;
  for (const r of list) {
    const start = (r[from] ?? r.regulatory?.[from])?.slice(0, 10);
    const end = (r[to] ?? r.regulatory?.[to])?.slice(0, 10);
    if (!start || !end) continue;
    // Each ISO day is already a Singapore calendar date. Never infer elapsed hours.
    const days = (Date.parse(end) - Date.parse(start)) / 86400000;
    if (days < 0) {
      earlier++;
      continue;
    }
    measured.push({ id: r.id, name: r.organisation, start, end, days });
  }
  measured.sort((a, b) => a.days - b.days || a.id.localeCompare(b.id));
  const n = measured.length;
  const median = n
    ? (measured[(n - 1) >> 1].days + measured[n >> 1].days) / 2
    : null;
  const ends = index >= 3 ? [0, 30, 90, 180, 365, 730] : [0, 1, 3, 7, 14, 30];
  const bands = [...ends, Infinity].map((max, i) => {
    const min = i ? ends[i - 1] + 1 : 0;
    const label = !max
      ? "Same day"
      : max === Infinity
        ? min + "+ days"
        : max === min
          ? min === 1
            ? "Next day"
            : min + " days"
          : min + "–" + max + " days";
    return {
      label,
      // Keep the duration order for statistics and the CSV. Only the
      // expanded names use the most recent end of each date pair first.
      rows: measured
        .filter((x) => x.days >= min && x.days <= max)
        .sort(
          (a, b) =>
            b.end.localeCompare(a.end) ||
            b.start.localeCompare(a.start) ||
            a.id.localeCompare(b.id),
        ),
    };
  });
  return {
    measured,
    median,
    missing: list.length - n - earlier,
    earlier,
    bands,
  };
}

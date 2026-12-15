import { tableCSV } from "./model.js";

// Keep service relationships and similarly named businesses out of one another's histories.
export const listingDate = (r) =>
  r.disclosed?.slice(0, 10) || r.regulatory.published;
export const byLatest = (a, b) =>
  listingDate(b).localeCompare(listingDate(a)) || a.id.localeCompare(b.id);

export function organisations(records) {
  const groups = new Map();
  for (const r of [...records].sort(byLatest)) {
    if (!groups.has(r.organisation)) groups.set(r.organisation, []);
    groups.get(r.organisation).push(r);
  }
  return groups;
}

export const workTypes = {
  notice: {
    title: "Original notices",
    field: "sources",
    guide:
      "Find the organisation’s own public statement or a stock exchange filing. Check that it refers to this incident.",
  },
  geography: {
    title: "Population locations",
    field: "geography",
    guide:
      "Find the location of the people counted, or a separate Singapore figure. Check the scope of each figure against the original source.",
  },
  population: {
    title: "Missing headcounts",
    field: "impact",
    guide:
      "Look for a later count of people. Keep accounts, bookings and sessions separate. High and very high provisional ratings appear first.",
  },
  corroborate: {
    title: "Single sources",
    field: "sources",
    guide:
      "Find independent reporting, a regulator’s decision or a company notice. Check whether it adds evidence or repeats the existing account.",
  },
  disclosure: {
    title: "Disclosure dates",
    field: "disclosed",
    guide:
      "Find a dated public disclosure for this incident. A private notification or PDPC decision may have a different date.",
  },
};
const risk = ["Very high", "High", "Moderate", "Low", "Unassessed"];
export function worklists(records, requests) {
  const requested = new Set(requests);
  const largest = (a, b) =>
    (b.profile.scale.people ?? -1) - (a.profile.scale.people ?? -1) ||
    byLatest(a, b);
  return {
    notice: records.filter((r) => requested.has(r.id)).sort(byLatest),
    geography: records
      .filter((r) => r.geography.population_scope === "Unknown")
      .sort(largest),
    population: records
      .filter((r) => r.profile.scale.people == null)
      .sort(
        (a, b) =>
          risk.indexOf(a.profile.severity) - risk.indexOf(b.profile.severity) ||
          byLatest(a, b),
      ),
    corroborate: records.filter((r) => r.sources.length === 1).sort(largest),
    disclosure: records
      .filter((r) => !r.disclosed && r.regulatory)
      .sort(byLatest),
  };
}
export function workCSV(rows, key, version) {
  return tableCSV([
    [
      "edition",
      "task",
      "id",
      "organisation",
      "disclosed",
      "pdpc_publication",
      "people",
      "qualifier",
      "population_scope",
      "provisional_rating",
      "source_urls",
    ],
    ...rows.map((r) => [
      version,
      workTypes[key].title,
      r.id,
      r.organisation,
      r.disclosed,
      r.regulatory?.published,
      r.profile.scale.people,
      r.profile.scale.qualifier,
      r.geography.population_scope,
      r.profile.severity,
      r.sources.map((s) => s.url).join(" | "),
    ]),
  ]);
}

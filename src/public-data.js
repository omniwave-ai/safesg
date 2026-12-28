import {harmSummary} from "./harm-label.js";
import { listingDate, tableCSV } from "./model.js";
import { editionIncident } from "./record-citation.js";
export { listingDate };

// Share the date and count semantics between the API and the research export.
// An incident's reported unit can differ from the assessed population.
export function researchSummary(r, version) {
  const { scale } = r.profile;
  return {
    listed: listingDate(r),
    listed_by: r.disclosed ? "Public disclosure" : "PDPC publication",
    people: scale.people,
    qualifier: scale.qualifier,
    population_scope: r.geography.population_scope,
    scale_basis: scale.basis,
    reported_value: r.impact?.value ?? null,
    reported_unit: r.impact?.unit ?? null,
    reported_qualifier: r.impact?.qualifier ?? null,
    reported_scope: r.impact?.scope ?? null,
    edition_record: editionIncident(r, version),
  };
}

// Keep service relationships and similarly named businesses out of one another's histories.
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
    title: "Check people counts",
    field: "impact",
    guide:
      "Find how many distinct people were affected. A reported figure may count records, describe people at risk or cover overlapping groups. Check high and very high impact cases first.",
  },
  corroborate: {
    title: "One cited link",
    field: "sources",
    guide:
      "Find a second account. Explain who confirmed the fact and whether the new source adds evidence. Two links can repeat the same account.",
  },
  disclosure: {
    title: "Disclosure dates",
    field: "disclosed",
    guide:
      "Find a dated public disclosure for this incident. A private notification or PDPC decision may have a different date.",
  },
};
const risk = ["Very high", "High", "Moderate", "Limited", "Unassessed"];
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
          risk.indexOf(harmSummary(a).band.split(" to ")[0] || "Unassessed") - risk.indexOf(harmSummary(b).band.split(" to ")[0] || "Unassessed") ||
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
      "personal_harm",
      "source_urls",
      "scale_basis",
      "reported_value",
      "reported_unit",
      "reported_qualifier",
      "reported_scope",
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
      harmSummary(r).label || "Unassessed",
      r.sources.map((s) => s.url).join(" | "),
      r.profile.scale.basis,
      r.impact?.value,
      r.impact?.unit,
      r.impact?.qualifier,
      r.impact?.scope,
    ]),
  ]);
}

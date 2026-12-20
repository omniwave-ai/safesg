import {
  harmCoverage,
  harmGroups,
  harmVersion,
  timelineScore,
} from "./harm-label.js";
import { localFigures } from "./geography.js";
import { tableCSV } from "./model.js";
import { origin, personalHarmPath } from "./pages.js";
import { researchSummary } from "./public-data.js";
import { editionIncident } from "./record-citation.js";

export function level(r) {
  return (
    timelineScore(r) ||
    (harmCoverage(r) === "partial" ? "Partly assessed" : null)
  );
}

// view_url opens the current register with the same filters. edition_record
// points to the archived evidence used to make this particular export.
export function selectedIncidents(rows, columns, context) {
  const { release, hash } = context || {};
  return tableCSV([
    [
      ...columns.map((c) => c.key),
      ...(release
        ? [
            "edition",
            "through_sgt",
            "edition_record",
            "source_urls",
            "view_url",
          ]
        : []),
    ],
    ...rows.map((r) => [
      ...columns.map((c) => c.value(r)),
      ...(release
        ? [
            release.version,
            release.through,
            editionIncident(r, release.version),
            r.sources.map((s) => s.url).join(" | "),
            origin + hash,
          ]
        : []),
    ]),
  ]);
}

// Filters select incidents. Export every exposure in those incidents, including
// unassessed exposures, so a partial rating never appears to cover everyone.
export function selectedHarm(rows, { release, hash }) {
  return tableCSV([
    [
      "incident_id",
      "organisation",
      "group",
      "score",
      "band",
      "missing_reason",
      "source_urls",
      "edition",
      "method_version",
      "method",
      "through_sgt",
      "edition_record",
      "view_url",
    ],
    ...rows.flatMap((r) => {
      const groups = harmGroups(r);
      if (!groups.length)
        groups.push({ reason: "No assessment in this edition.", urls: [] });
      return groups.map((g) => [
        r.id,
        r.organisation,
        g.group,
        g.score,
        g.band,
        g.reason,
        g.urls.join(" | "),
        release.version,
        harmVersion,
        origin + personalHarmPath,
        release.through,
        editionIncident(r, release.version),
        origin + hash,
      ]);
    }),
  ]);
}

export function selectedImpact(
  rows,
  { release, hash, mode, choice, displayAmount },
) {
  const pdpc = mode === "pdpc";
  const fields = {
    id: (r) => r.id,
    organisation: (r) => r.organisation,
    listed: (r) => (pdpc ? r.regulatory.published : r.snapshot.listed),
    basis: (r) => (!pdpc && r.disclosed ? "Disclosure" : "PDPC"),
    sector: (r) => r.sector,
    people: (r) => r.snapshot.people,
    scope: (r) => r.snapshot.population_scope,
    sources: (r) => r.sources.length,
    severity: level,
    qualifier: (r) => r.snapshot.qualifier,
    scale_basis: (r) => r.snapshot.scale_basis,
    reported_value: (r) => r.snapshot.reported_value,
    reported_unit: (r) => r.snapshot.reported_unit,
    reported_qualifier: (r) => r.snapshot.reported_qualifier,
    reported_scope: (r) => r.snapshot.reported_scope,
    displayed_amount: displayAmount,
    ...(choice === "gLocal"
      ? {
          local_value: (r) => r.local.value,
          local_unit: (r) => r.local.unit,
          local_qualifier: (r) => r.local.qualifier,
          local_scope: (r) => r.local.scope,
          local_label: (r) => r.local.label,
        }
      : {}),
  };
  return selectedIncidents(
    rows.map((r) => ({
      ...r,
      snapshot: researchSummary(r, release.version),
      local: choice === "gLocal" ? localFigures(r)[0] : null,
    })),
    Object.entries(fields).map(([key, value]) => ({ key, value })),
    { release, hash },
  );
}

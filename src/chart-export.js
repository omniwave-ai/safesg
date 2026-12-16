import { buckets, dayOf, select, tableCSV } from "./model.js";
import { origin } from "./pages.js";

// Keep each chart bucket, including empty periods. The ID list lets a reader
// reproduce counts even when several incidents share one PDPC publication.
export function chartCSV(records, release, filters) {
  const { mode, period, sector, status, q, field } = filters;
  const basis = {
    news: "public_disclosure",
    occurred: "incident_start",
    pdpc: "pdpc_publication",
  }[mode];
  if (!basis) throw Error("Select a single date basis");
  const rows = select(records, release.through, filters);
  const withDate = select(records, release.through, { mode }).length;
  const pdpc = mode === "pdpc";
  const groups = buckets(rows, release.through, mode, period);
  return tableCSV([
    [
      "edition",
      "through_sgt",
      "scope",
      "date_basis",
      "range_days",
      "from_sgt",
      "to_sgt",
      "incidents",
      ...(pdpc
        ? ["voluntary_undertakings", "other_decisions", "unique_publications"]
        : ["confirmed", "reported"]),
      "matching_incidents",
      "register_with_date",
      "register_total",
      "query",
      "sector",
      pdpc ? "outcome" : "status",
      "information",
      "incident_ids",
      "edition_json",
    ],
    ...groups.map(({ from, to, n, primary }) => {
      const items = rows.filter(
        (r) => dayOf(r, mode) >= from && dayOf(r, mode) <= to,
      );
      return [
        release.version,
        release.through,
        "Singapore-linked incidents in SafeSG",
        basis,
        period || "all",
        from,
        to,
        n,
        primary,
        n - primary,
        ...(pdpc
          ? [new Set(items.map((r) => r.regulatory.publication_url)).size]
          : []),
        rows.length,
        withDate,
        records.length,
        q,
        sector,
        status,
        field,
        items.map((r) => r.id).join(" | "),
        origin + "releases/" + release.version + "/incidents.json",
      ];
    }),
  ]);
}

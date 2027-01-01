import {harmSummary,harmCoverage,harmVersion} from "./harm-label.js";
import {headline,editorial} from "./newsroom.js";
import timelineCopy from "./timeline-copy.json" with { type: "json" };
import { measures, scopeReason, overviewScope } from "./geography.js";
import { claims, intervals, timings } from "./claims.js";
export const countLabel = (n, unit) => n + " " + unit + (n === 1 ? "" : "s");
// Local calendar keys are ISO days in Singapore. UTC arithmetic avoids the reader's time zone.
export const fourWeeks = 4 * 7;
export const listingDate = (r) =>
  r.disclosed?.slice(0, 10) || r.regulatory?.published;
export const dayOf = (r, mode) =>
  mode === "listed"
    ? listingDate(r)
    : mode === "pdpc"
      ? r.regulatory?.published
      : (mode === "occurred" ? r.occurred : r.disclosed)?.slice(0, 10);

// Each date belongs to its own year. Coverage is measured within the PDPC
// publication cohort, even when a known disclosure fell in an earlier year.
export function yearlyCoverage(records, through) {
  const years = new Map();
  for (const r of records) {
    for (const mode of ["news", "occurred", "pdpc"]) {
      const day = dayOf(r, mode);
      if (!day || day > through) continue;
      const year = day.slice(0, 4);
      if (!years.has(year))
        years.set(year, { year, news: 0, occurred: 0, pdpc: 0, dated: 0 });
      const row = years.get(year);
      row[mode]++;
      if (mode === "pdpc" && dayOf(r, "news") && dayOf(r, "news") <= through)
        row.dated++;
    }
  }
  return [...years.values()].sort((a, b) => b.year.localeCompare(a.year));
}

export function shift(day, n) {
  const d = new Date(day + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const monday = (d) =>
  shift(d, -((new Date(d + "T00:00:00Z").getUTCDay() + 6) % 7));
export const format = (d, year = true) =>
  new Date(d.slice(0, 10) + "T00:00:00Z").toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: year ? "numeric" : undefined,
    timeZone: "UTC",
  });
export const impact = (r) =>
  r.impact
    ? [
        r.impact.qualifier === "exact" ? "" : r.impact.qualifier,
        r.impact.value.toLocaleString("en-SG"),
        r.impact.value === 1 && r.impact.unit === "people" ? "person" : r.impact.unit,
      ]
        .join(" ")
        .trim()
    : "Count unknown";
export const compactName = (x) =>
  x
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]/gu, "");
export const providerNames = (r) =>
  (
    r.providers ??
    r.profile?.facts?.suppliers?.map((s) => s.provider) ??
    []
  ).filter((x) => !x.includes("(unnamed)"));
// The service shown on the PPLingo mark is named in paragraph 4 of its
// PDPC decision. Keep this search synonym local to the incident.
export const serviceNames = (r) => (r.id === "SG-5132" ? ["LingoAce"] : []);

// Reviewed summaries for the recent disclosures and the timeline.
// Match the reviewed title exactly so a revision retires the short versions.
export const timelineWording = ({ title }) =>
  Object.hasOwn(timelineCopy, title) ? timelineCopy[title] : null;

export function searchRecords(q, nameOnly = false) {
  const compact = compactName;
  const brand = compact(q || "");
  return (r) => {
    const names = [
      r.id,
      r.organisation,
      ...r.related,
      ...providerNames(r),
      ...serviceNames(r),
    ];
    if (nameOnly) return names.some((name) => compact(name) === brand);
    const copy = timelineWording(r);
    const text = [
      ...names,
      r.title, headline(r), editorial(r).deck,
      copy?.headline,
      copy?.caption,
      copy?.recent,
      r.summary,
      r.sector,
      r.category,
      ...r.information,
    ]
      .join(" ")
      .toLowerCase();
    return (
      !q ||
      (brand.length >= 3 && names.some((x) => compact(x).includes(brand))) ||
      q
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .every((t) => text.includes(t))
    );
  };
}
// Preserve Singapore clock times within a disclosure day. Leave date-only
// records after timed reports without inventing midnight timestamps.
export function newestFirst(a, b, mode) {
  const key = (r) =>
    (mode === "listed" || mode === "news") && r.disclosed
      ? r.disclosed
      : dayOf(r, mode);
  return key(b).localeCompare(key(a)) || a.id.localeCompare(b.id);
}
export function select(records, through, f) {
  const { mode, period, sector, status, q, field, bin } = f;
  const low = period ? shift(through, 1 - period) : "0000-01-01";
  const matches = searchRecords(q, f.nameOnly);
  const found = records.filter((r) => {
    const d = dayOf(r, mode);
    if (!d || d < low || d > through || (bin && (d < bin[0] || d > bin[1])))
      return false;
    if (
      (sector && r.sector !== sector) ||
      (status &&
        (mode === "pdpc" ? r.regulatory.outcome : r.status) !== status) ||
      (field && !r.information.includes(field))
    )
      return false;
    return matches(r);
  });
  return found.sort((a, b) => newestFirst(a, b, mode));
}
export function buckets(records, through, mode, period) {
  const start = period
    ? shift(through, 1 - period)
    : records.map((x) => dayOf(x, mode)).sort()[0] || through;
  const weekly = period === 90,
    annual = !period;
  const result = [];
  for (let from = start; from <= through;) {
    const end = annual
      ? from.slice(0, 4) + "-12-31"
      : period === 365
        ? new Date(
            Date.UTC(Number(from.slice(0, 4)), Number(from.slice(5, 7)), 0),
          )
            .toISOString()
            .slice(0, 10)
        : weekly
          ? shift(monday(from), 6)
          : from;
    const to = end > through ? through : end;
    const included = records.filter(
      (r) => dayOf(r, mode) >= from && dayOf(r, mode) <= to,
    );
    const primary = included.filter((r) =>
      mode === "listed"
        ? r.disclosed
        : mode === "pdpc"
          ? r.regulatory.outcome === "Voluntary undertaking"
          : r.status === "Confirmed",
    ).length;
    result.push({ from, to, n: included.length, primary });
    from = shift(to, 1);
  }
  return result;
}
export function tableCSV(lines) {
  const quote = (v) => {
    let t = String(v ?? "");
    if (/^\s*[=+@-]/.test(t)) t = "'" + t;
    return '"' + t.replaceAll('"', '""') + '"';
  };
  return lines.map((a) => a.map(quote).join(",")).join("\r\n") + "\r\n";
}
export function csv(rows) {
  const columns = [
    "id",
    "uuid",
    "organisation",
    "sector",
    "title",
    "summary",
    "disclosed",
    "occurred",
    "discovered",
    "notified",
    "status",
    "category",
    "information",
    "related",
    "impact_value",
    "unit",
    "qualifier",
    "pdpc_publication",
    "outcome",
    "penalty_sgd",
    "notified_pdpc",
    "pdpc_url",
    "sources",
    "reviewed_source_roles",
    "assessment_actor",
    "assessment_action",
    "assessment_asset",
    "assessment_attributes",
    "assessment_source",
    "impact_scope",
    "source_occurred",
    "source_discovered",
    "source_notified",
    "source_disclosed",
    "source_impact",
    "measure_scope",
    "population_scope",
    "geographic_basis",
    "geographic_source",
    "source_comparisons",
    "source_notified_pdpc",
  ];
  return tableCSV([
    columns,
    ...rows.map((r) => [
      ...columns.slice(0, 12).map((k) => r[k]),
      r.information.join(" | "),
      r.related.join(" | "),
      r.impact?.value,
      r.impact?.unit,
      r.impact?.qualifier,
      r.regulatory?.published,
      r.regulatory?.outcome,
      r.regulatory?.penalty_sgd,
      r.regulatory?.notified_pdpc,
      r.regulatory?.publication_url,
      r.sources.map((s) => s.url).join(" | "),
      r.sources.map((s) => s.role || "").join(" | "),
      r.assessment?.actor,
      r.assessment?.action,
      r.assessment?.asset,
      r.assessment?.attributes.join(" | "),
      r.assessment?.source,
      r.impact?.scope,
      ...["occurred", "discovered", "notified", "disclosed", "impact"].map(
        (k) => r.citations[k],
      ),
      r.geography.scope,
      r.geography.population_scope,
      r.geography.basis,
      r.geography.source,
      r.geography.comparisons.length,
      r.regulatory?.notified_pdpc
        ? (r.citations.notified_pdpc ?? r.regulatory.publication_url)
        : "",
    ]),
  ]);
}
export function evidenceCSV(records) {
  return tableCSV([
    [
      "id",
      "field",
      "value",
      "unit",
      "qualifier",
      "scope",
      "figure_label",
      "update_date",
      "publisher",
      "source_published",
      "source_url",
      "source_updated",
    ],
    ...records.flatMap((r) =>
      claims(r).map(({ key, value, url, day, amount: figure }) => {
        const s = r.sources.find((s) => s.url === url);
        const amount = key === "impact" ? r.impact : figure;
        return [
          r.id,
          key,
          value,
          key === "penalty_sgd" ? "SGD" : amount?.unit,
          amount?.qualifier,
          amount?.scope,
          amount?.label,
          day,
          s.publisher,
          s.date_basis ? "" : s.published,
          url,
          s.date_basis ? s.published : "",
        ];
      }),
    ),
  ]);
}
export const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

export function revisionsCSV(records) {
  return tableCSV([
    ["edition", "id", "field", "reason", "source_url"],
    ...records.flatMap((r) =>
      (r.revisions || []).map((c) => [
        c.edition,
        r.id,
        c.field,
        c.reason,
        c.source,
      ]),
    ),
  ]);
}

export function timingCSV(records) {
  return tableCSV([
    [
      "id",
      "interval",
      "start_field",
      "end_field",
      "start_date",
      "end_date",
      "calendar_days",
      "start_source",
      "end_source",
    ],
    ...intervals.flatMap(([start, end, name], index) => {
      const byId = new Map(records.map((r) => [r.id, r]));
      return timings(records, index).measured.map((m) => {
        const r = byId.get(m.id);
        const source = (k) => r.citations[k] ?? r.regulatory?.publication_url;
        return [
          m.id,
          name,
          start,
          end,
          m.start,
          m.end,
          m.days,
          source(start),
          source(end),
        ];
      });
    }),
  ]);
}

export function impactCSV(records) {
  return tableCSV([
    [
      "id",
      "organisation",
      "profile_version",
      "review_status",
      "scale_band",
      "people",
      "people_qualifier",
      "scale_basis",
      "reported_value",
      "unit",
      "qualifier",
      "geographic_scope",
      "exposure",
      "exposure_evidence",
      "sensitivity_groups",
      "reported_fields",
      "known_effects",
      "reported_consequences",
      "potential_harm",
      "harm_coverage", "harm_method", "legacy_profile_rating",
      "possible_consequence",
      "legacy_profile_reason",
      "supplier_links",
      "scale_source",
      "exposure_source",
      "information_source",
      "consequence_sources",
      "supplier_sources",
      "scope_note",
      "scope_source",
      "measure_scope",
      "population_scope",
      "geographic_basis",
      "geographic_source",
      "source_comparisons",
      "source_notified_pdpc",
      "follow_up",
      "people_overview",
      "population_group",
      "population_source",
    ],
    ...records.map((r) => {
      const p = r.profile,
        f = p.facts;
      return [
        r.id,
        r.organisation,
        p.method,
        p.review,
        p.scale.band,
        p.scale.people,
        p.scale.qualifier,
        p.scale.basis,
        r.impact?.value,
        r.impact?.unit,
        r.impact?.qualifier,
        r.impact?.scope,
        p.exposure,
        p.confidence,
        p.groups.join(" | "),
        r.information.join(" | "),
        r.assessment.attributes.join(" | "),
        (f.consequences || []).map((n) => n.label).join(" | "),
        harmSummary(r).band || "Unassessed", harmCoverage(r), harmVersion, p.severity,
        p.possible,
        p.reason,
        (f.suppliers || [])
          .map((n) => n.provider + " → " + n.service)
          .join(" | "),
        p.scale.source,
        p.source,
        p.information_source,
        (f.consequences || []).map((n) => n.source).join(" | "),
        (f.suppliers || []).map((n) => n.source).join(" | "),
        f.scope_note?.label,
        f.scope_note?.source,
        r.geography.scope,
        r.geography.population_scope,
        r.geography.basis,
        r.geography.source,
        r.geography.comparisons.length,
        r.regulatory?.notified_pdpc
          ? (r.citations.notified_pdpc ?? r.regulatory.publication_url)
          : "",
        scopeReason(r),
        overviewScope(r.geography.population_scope),
        r.geography.population_group,
        r.profile.scale.source,
      ];
    }),
  ]);
}

export function geographyCSV(records) {
  return tableCSV([
    [
      "id",
      "organisation",
      "measure_scope",
      "population_scope",
      "role",
      "group",
      "value",
      "unit",
      "qualifier",
      "scope",
      "source_url",
      "source_published",
      "geographic_basis",
      "geographic_source",
      "comparisons",
      "follow_up",
      "people_overview",
      "population_group",
      "population_source",
    ],
    ...records.flatMap((r) => {
      const amounts = measures(r),
        g = r.geography;
      return (
        amounts.length
          ? amounts
          : [{ role: "No figure", scope: "Undisclosed", source: g.source }]
      ).map((m) => [
        r.id,
        r.organisation,
        g.scope,
        g.population_scope,
        m.role,
        m.label,
        m.value,
        m.unit,
        m.qualifier,
        m.scope,
        m.source,
        r.sources.find((s) => s.url === m.source)?.published,
        g.basis,
        g.source,
        g.comparisons
          .map((c) => c.relation + " · " + c.note + " " + c.source)
          .join(" | "),
        scopeReason(r),
        overviewScope(r.geography.population_scope),
        r.geography.population_group,
        r.profile.scale.source,
      ]);
    }),
  ]);
}

// A footprint belongs to a measured group, never to an organisation or a server.
export const scopes = [
  "Singapore-specific",
  "Singapore service",
  "Regional",
  "Global",
  "Multiple markets",
  "Unknown",
];
export const local = (scope) => scopes.slice(0, 2).includes(scope);
export function measures(r) {
  const group = r.profile.facts.people;
  return [
    ...(r.impact
      ? [
          {
            ...r.impact,
            role: "Headline",
            label: "Reported amount",
            source: r.citations.impact,
          },
        ]
      : []),
    ...(r.figures || []).map((f) => ({ ...f, role: "Separate figure" })),
    ...(group
      ? [
          {
            ...group,
            role: "Population basis",
            unit: "people",
            qualifier: "exact",
          },
        ]
      : []),
  ];
}
export function footprint(r) {
  const all = measures(r);
  const selected = r.impact || r.profile.facts.people;
  const separate = [...new Set(all.map((a) => a.scope))];
  const scope =
    selected?.scope ??
    (separate.length === 0
      ? "Undisclosed"
      : separate.length === 1
        ? separate[0]
        : "Separate groups");
  const population_scope = r.profile.scale.people
    ? (r.profile.facts.people || r.impact)?.scope
    : all.length
      ? "Other figures only"
      : "Undisclosed";
  return { scope, population_scope };
}
export const groupLabels = [
  ["Singapore-specific", "Singapore group"],
  ["Singapore service", "Singapore service"],
  ["Regional", "Regional"],
  ["Global", "Global"],
  ["Multiple markets", "Multiple markets"],
  ["Unknown", "Location unspecified"],
  ["Other figures only", "Other figures only"],
  ["Undisclosed", "No figure found"],
];
export const scopeLabel = (v) => groupLabels.find(([k]) => k === v)?.[1] || v;
// The Singapore drill-down shows one amount per incident. Prefer a
// documented Singapore subset to a service total that can include visitors.
// Keep the original order within each scope and in the complete export.
export const localFigures = (r) =>
  measures(r)
    .filter((f) => local(f.scope))
    .sort((a, b) => scopes.indexOf(a.scope) - scopes.indexOf(b.scope));
export const scopeReason = (r) => {
  const p = r.geography.population_scope;
  if (p === "Undisclosed") return "Look for a later count";
  if (p === "Other figures only") return "Look for an affected people count";
  if (p === "Unknown") return "Check geographic boundary";
  if (p === "Singapore-specific") return "Check for corrections";
  if (p === "Singapore service") return "Check for a local people breakdown";
  return localFigures(r).length
    ? "Reconcile local figure with wider count"
    : "Look for Singapore breakdown";
};

// Keep the complete evidence categories in the data and offer a short reader view.
export const overviewGroups = [
  ["Singapore-specific", "Singapore group"],
  ["Singapore service", "Singapore service"],
  ["Across markets", "Across markets"],
  ["Unknown", "Location unspecified"],
  ["No estimate", "No headcount"],
];
export function overviewScope(value) {
  if (["Regional", "Global", "Multiple markets"].includes(value))
    return "Across markets";
  if (["Other figures only", "Undisclosed"].includes(value))
    return "No estimate";
  return value;
}
export function populationText(r, compact = false) {
  const { people, qualifier } = r.profile.scale;
  if (!people) return "No headcount";
  const rounded =
    compact && people >= 10000 && ["about", "exact"].includes(qualifier);
  const n = rounded ? Number(people.toPrecision(3)) : people;
  const prefix =
    rounded && people !== n
      ? "about "
      : qualifier === "exact"
        ? ""
        : qualifier + " ";
  const label =
    compact && n >= 1000000
      ? (n / 1000000).toLocaleString("en-SG", { maximumFractionDigits: 6 }) +
        " million"
      : n.toLocaleString("en-SG");
  return prefix + label + (people === 1 ? " person" : " people");
}

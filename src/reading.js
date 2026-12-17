import icons from "./brands.json" with { type: "json" };
import { newestFirst, dayOf, format, esc, shift, impact } from "./model.js";
import { populationText, scopeLabel } from "./geography.js";

export function searchBox(id = "q", subject = "incidents") {
  return `<label class=query>ICON_SearchMd<input id="${esc(id)}" type=search maxlength=180 aria-label="Search ${esc(subject)}" placeholder="Name or ID"></label>`;
}
export function resetButton(id = "reset") {
  return `<button id="${esc(id)}" class=filter-reset aria-label="Reset filters" title="Reset filters">ICON_RefreshCcw01</button>`;
}

// Only reviewed organisation matches use local website icons. No requests to logo services.
export function brand(r, { eager = false, library = icons } = {}) {
  const name = r.organisation;
  const mark = Object.hasOwn(library, name) && library[name];
  return mark
    ? `<span class="brand official${mark.dark ? " reversed" : ""}" aria-hidden="true"><img width="30" height="30" loading="${eager || mark.icon.startsWith("data:") ? "eager" : "lazy"}" decoding="async" alt="" src="${esc(mark.icon)}"></span>`
    : "";
}

// Keep the archived edition intact. These trailing editorial notes duplicate
// the dated evidence below the summary in older editions.
export function readerSummary({ summary }) {
  for (const suffix of [
    " No earlier public notice date has been assigned.",
    " The news report describes the PDPC decision.",
  ]) {
    if (summary.endsWith(suffix)) return summary.slice(0, -suffix.length);
  }
  return summary;
}

// Use the full published title when its opening words aren't the organisation name.
export function caption(r) {
  const title = r.title.trim();
  if (!title.startsWith(r.organisation + " ")) return title;
  const rest = title.slice(r.organisation.length + 1);
  return rest.charAt(0).toUpperCase() + rest.slice(1);
}

export const orders = {
  newest: "Newest first",
  updated: "Latest activity",
  largest: "Most people",
  name: "Company A–Z",
  oldest: "Oldest first",
};
export function activity(r, mode) {
  const day = dayOf(r, mode);
  return r.updates.reduce((d, u) => (u.date > d ? u.date : d), day);
}
export function orderRows(list, mode, order) {
  const name = new Intl.Collator("en-SG", {
    numeric: true,
    sensitivity: "base",
  });
  const newest = (a, b) => newestFirst(a, b, mode);
  return [...list].sort((a, b) => {
    if (order === "updated")
      return activity(b, mode).localeCompare(activity(a, mode)) || newest(a, b);
    if (order === "largest")
      return (
        (b.profile.scale.people ?? -1) - (a.profile.scale.people ?? -1) ||
        newest(a, b)
      );
    if (order === "name")
      return name.compare(a.organisation, b.organisation) || newest(a, b);
    if (order === "oldest") return newestFirst(b, a, mode);
    return newest(a, b);
  });
}
// Preserve source units and bounds. A local measure may cover accounts
// while the wider estimate counts people. Never subtract or combine them.
export function marketFigures(r) {
  const scope = r.impact?.scope;
  if (!["Regional", "Global", "Multiple markets"].includes(scope)) return [];
  const area =
    scope === "Global"
      ? "worldwide"
      : scope === "Regional"
        ? "across the region"
        : "across markets";
  return [
    { text: impact(r) + " " + area, source: r.citations?.impact },
    ...(r.figures || [])
      .filter((f) => f.scope === "Singapore-specific")
      .map((f) => ({
        text: impact({ impact: f }) + " in Singapore",
        source: f.source,
      })),
  ];
}

export const rankedCount = (r) =>
  r.profile.scale.people
    ? populationText(r) + " · " + scopeLabel(r.geography.population_scope)
    : "No headcount";
// Include today in Singapore and the preceding four days. Each incident
// contributes its most recent activity, independently of the chart date.
export const recentDays = 5;
export function highlights(records, today) {
  const first = shift(today, 1 - recentDays);
  const rows = [];
  for (const record of records) {
    let selected;
    function consider(stamp, label, text) {
      const date = stamp?.slice(0, 10);
      if (
        !date ||
        date < first ||
        date > today ||
        (selected && date <= selected.date)
      )
        return;
      selected = { record, date, stamp, label, text };
    }
    for (const update of record.updates)
      consider(update.date, "update", update.text.split(/(?<=\.) /)[0]);
    const title =
      record.title.includes(record.organisation) ||
      record.title.includes(
        record.organisation.split(" ").slice(0, 2).join(" "),
      )
        ? record.title
        : record.organisation + " · " + record.title;
    consider(record.disclosed, "", title);
    consider(record.regulatory?.published, "PDPC", title);
    if (selected) rows.push(selected);
  }
  return rows.sort(
    (a, b) =>
      b.stamp.localeCompare(a.stamp) ||
      (b.record.disclosed || "").localeCompare(a.record.disclosed || "") ||
      a.record.id.localeCompare(b.record.id),
  );
}

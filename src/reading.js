import icons from "./brands.json" with { type: "json" };
import { dayOf, format, esc, shift } from "./model.js";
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
  const newest = (a, b) =>
    dayOf(b, mode).localeCompare(dayOf(a, mode)) || a.id.localeCompare(b.id);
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
    if (order === "oldest")
      return (
        dayOf(a, mode).localeCompare(dayOf(b, mode)) || a.id.localeCompare(b.id)
      );
    return newest(a, b);
  });
}
export const rankedCount = (r) =>
  r.profile.scale.people
    ? populationText(r) + " · " + scopeLabel(r.geography.population_scope)
    : "No headcount";
export function highlights(records, through) {
  return records
    .flatMap((r) =>
      r.updates
        .filter(
          (u) =>
            r.disclosed &&
            u.date > r.disclosed.slice(0, 10) &&
            u.date >= shift(through, -6),
        )
        .map((u) => ({ ...u, record: r })),
    )
    .sort(
      (a, b) =>
        b.date.localeCompare(a.date) ||
        b.record.disclosed.localeCompare(a.record.disclosed) ||
        a.record.id.localeCompare(b.record.id),
    );
}

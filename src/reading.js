import { markFor } from "./marks.js";
import {headline,editorial} from "./newsroom.js";
import icons from "./brands.json" with { type: "json" };
import {
  newestFirst,
  dayOf,
  format,
  esc,
  shift,
  impact,

} from "./model.js";
import { populationText, scopeLabel } from "./geography.js";

export function searchBox(id = "q", subject = "incidents") {
  return `<label class=query>ICON_SearchMd<input id="${esc(id)}" type=search maxlength=180 aria-label="Search ${esc(subject)}" placeholder="${id === "notice-finder" ? "Organisation, service or ID" : "Name or ID"}"></label>`;
}
export function resetButton(id = "reset") {
  return `<button id="${esc(id)}" class=filter-reset aria-label="Reset filters" title="Reset filters">ICON_RefreshCcw01</button>`;
}

// Only reviewed organisation matches use local website icons. No requests to logo services.
export function brand(r, { eager = false, library = icons } = {}) {
  const name = r.organisation;
  const mark = markFor(library, name, r.id);
  if (!mark && r.id) {
    const words = name.replace(/^The /i, "").match(/[\p{L}\p{N}]+/gu) || [];
    const initials = words.map(word => Array.from(word)[0]).join("").toUpperCase();
    const label = initials.length === 3 && r.related?.includes(initials)
      ? initials : Array.from(initials).slice(0, 2).join("");
    return `<span class="brand initials" aria-hidden="true">${esc(label || "·")}</span>`;
  }
  // The 2019 Everlast masthead has its emblem at the left of a wide wordmark.
  const emblem = mark?.incident === "SG-5130" && mark.representation?.kind === "group";
  const credit = mark?.representation?.name;
  return mark
    ? `<span class="brand official${mark.dark ? " reversed" : ""}${emblem ? " everlast" : ""}"${credit ? ` title="${esc(credit)}"` : ""} aria-hidden="true"><img width="30" height="30" loading="${eager || mark.icon.startsWith("data:") ? "eager" : "lazy"}" decoding="async" alt="" src="${esc(mark.icon)}"></span>`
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

// Avoid dropping the subject of headlines that start with an organisation.
export function caption(record) {
  return headline(record);
}

export const orders = {
  newest: "Newest first",
  updated: "Latest activity",
  largest: "People affected",
  name: "Name A–Z",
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
// An update or a regulatory publication never restarts the disclosure window.
export const recentDays = 3;
export function highlights(records, today) {
  const first = shift(today, 1 - recentDays);
  return records
    .filter((r) => {
      const day = dayOf(r, "news");
      return day && day >= first && day <= today;
    })
    .sort((a, b) => newestFirst(a, b, "news"))
    .map((record) => {
      const { organisation } = record;
      const title = headline(record);
      const named =
        title.includes(organisation) ||
        title.includes(organisation.split(" ").slice(0, 2).join(" "));
      return {
        record,
        date: dayOf(record, "news"),
        text: named ? title : organisation + " · " + title,
      };
    });
}

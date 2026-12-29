import { fourWeeks, format, shift, countLabel } from "./model.js";
export const statuses = ["Confirmed", "Reported"];
export const dateLabel = (a, b) =>
  a === b
    ? format(a)
    : format(a, a.slice(0, 4) !== b.slice(0, 4)) + " – " + format(b);

// Static preview and interactive chart use the same dates, legend and layout.
export function timelineChart(
  days,
  { through, mode, period, bin = null, interactive = true, patterns = false },
) {
  const listed = mode === "listed",
    pdpc = mode === "pdpc",
    occurred = mode === "occurred";
  const splitCounts = (primary, n) =>
    listed
      ? [primary + " by disclosure date", n - primary + " by PDPC date"]
      : pdpc
        ? [
            countLabel(primary, "incident") + " linked to undertakings",
            countLabel(n - primary, "incident") + " linked to decisions",
          ]
        : [primary + " confirmed", n - primary + " reported"];
  const unit = !period
    ? (patterns ? "Yearly" : "Annual")
    : period === 365
      ? "Monthly"
      : period === 90
        ? "Weekly"
        : "Daily";
  const primaryCount = days.reduce((sum, day) => sum + day.primary, 0);
  const legend = listed
    ? splitCounts(
        primaryCount,
        days.reduce((total, d) => total + d.n, 0),
      )
    : pdpc
      ? ["Undertakings", "Decisions"]
      : statuses;
  const peak = Math.max(1, ...days.map((d) => d.n));
  const range = period
    ? dateLabel(shift(through, 1 - period), through)
    : "All recorded dates";
  const step = Math.ceil(
    days.length / (period === fourWeeks || period === 90 ? 6 : 7),
  );
  return `<div class="split caption"><b>${unit} ${listed ? "listings" : pdpc ? "incidents by PDPC date" : occurred ? "incident dates" : "disclosures"} · ${range}</b><div class=legend><span>${legend[0]}</span><span>${legend[1]}</span></div></div><div class="plot ${!period ? "annual" : ""}" data-period="${period || 0}">
  ${days
    .map(({ from, to, n, primary }, i) => {
      const text = [dateLabel(from, to), ...splitCounts(primary, n)].join(", ");
      const axis = !period
        ? from.slice(0, 4)
        : period === 365
          ? new Date(from + "T00:00:00Z").toLocaleDateString("en-GB", {
              month: "short",
              timeZone: "UTC",
            })
          : format(from, false);
      const tick = patterns && period === 365 && (i === 0 || i === days.length - 1)
        ? axis + " ’" + from.slice(2, 4) : axis;
      const bar = `<i class=bar style="height:${(n / peak) * 100}%;${n ? "background:linear-gradient(to top,var(--series) " + (primary / n) * 100 + "%,var(--series-alt) " + (primary / n) * 100 + "%)" : ""}">${n ? "<b>" + n + "</b>" : ""}</i><span${patterns ? (i % step ? ' class="minor-tick"' : '') : period === fourWeeks && i % step !== 0 ? " class=extra-day" : ""}>${patterns || period === fourWeeks || !period || i % step === 0 ? tick : ""}</span>`;
      return interactive
        ? `<button class=day data-i="${i}" title="${text}" aria-label="${text}" aria-pressed="${from === bin?.[0]}" ${n ? "" : "disabled"}>${bar}</button>`
        : `<div class=day role="img" aria-label="${text}">${bar}</div>`;
    })
    .join("")}</div>`;
}

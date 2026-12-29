import { shortStamp, scanStatus, scanIntervalHours } from "./scanner.js";
import { dayOf, esc, format } from "./model.js";
import { intervals, timings } from "./claims.js";

const dayCount = (n) =>
  n === 0 ? "Same day" : n + " " + (n === 1 ? "day" : "days");
export function healthHTML(h, now = Date.now(), live = false) {
  const state = scanStatus(h, now);
  if (!h?.checks?.length)
    return '<section class="health"><h2>Collection history</h2><p>Scan details are unavailable for this edition.</p></section>';
  const summary = ["Publisher", "Availability"]
    .map((kind) => {
      const rows = h.checks.filter((c) => c.kind === kind);
      return (
        rows.filter((c) => c.ok && c.checked).length +
        " of " +
        rows.length +
        " " +
        (kind === "Publisher" ? "publisher checks" : "service monitors")
      );
    })
    .join(" and ");
  const note = state.sourceGaps
    ? " Some sources could not be checked. Recent reports may be missing."
    : state.incomplete
      ? " Some verification checks need follow-up. A feed can respond even when an individual article is unavailable."
      : "";
  return `<section class="health"><h2>Collection history</h2>
  <p>${state.stamp ? `${live ? "Last scan" : "Snapshot"} · ${state.stamp}<br>` : ""}${summary} passed.${note}${!state.stamp ? " Scan time unavailable." : ""} <strong class="${live && state.older ? "stale" : "scan-age stale"}">The last full scan was over eight hours ago.</strong></p>
  <details><summary>Check each source</summary>
  <table><thead><tr><th scope=col>Source</th><th scope=col>Result</th><th scope=col>Last success (SGT)</th></tr></thead><tbody>${h.checks.map((c) => `<tr><td>${esc(c.source)}${c.kind === "Availability" ? " · service" : ""}</td><td>${!c.checked ? "Missed" : c.ok ? "Passed" : "Failed"}</td><td>${shortStamp(c.last_success)}</td></tr>`).join("")}</tbody></table>
  <p>We check news feeds every 15 minutes and verify reports every ${scanIntervalHours} hours. We exclude articles we can’t read from the verified results. When a report adds details to an existing case, we update that listing.</p>
  </details></section>`;
}
const stamp = (day) => `<time datetime="${day}">${format(day)}</time>`;
function bar(label, n, peak, children) {
  const s = `<span>${esc(label)}</span><span class="track"><i style="width:${(n / Math.max(1, peak)) * 100}%"></i></span><strong>${n}</strong>`;
  return n
    ? `<details><summary>${s}</summary><ul>${children}</ul></details>`
    : `<div class=zero>${s}</div>`;
}
export function timingSection(list, metric, link, change) {
  const section = document.createElement("section");
  section.className = "measure";
  section.innerHTML = `<h2>Time between events</h2>
 <label for="interval">Compare two dates</label><select id="interval">${intervals.map(([, , label], i) => `<option value="${i}">${esc(label)}</option>`).join("")}</select>
 <div id="duration"></div>
 <details class="explain"><summary>How we counted days</summary><p>We compare Singapore calendar dates for the selected incidents. A private notice may come before a public report. The median describes this sample only and cannot establish compliance.</p></details>`;
  const menu = section.querySelector("select");
  menu.value = String(metric);
  const draw = () => {
    const { measured, median, missing, earlier, bands } = timings(
      list,
      +menu.value,
    );
    const peak = Math.max(...bands.map((b) => b.rows.length));
    const result = section.querySelector("#duration");
    const missingText = missing
      ? ` · ${missing} missing at least one date`
      : "";
    const earlierText = earlier ? ` · ${earlier} in reverse order` : "";
    result.innerHTML =
      `<div class="sample" role="status"><strong>${median === null ? "No comparable dates" : "Median of " + (median === 0 ? "0 days" : dayCount(median))}</strong><span>${measured.length} of ${list.length} incidents${missingText}${earlierText}</span></div>` +
      (measured.length
        ? `<div class="drill">${bands.map((b) => bar(b.label, b.rows.length, peak, b.rows.map((row) => `<li><a href="${esc(link(row.id))}">${esc(row.name)}</a><span>${stamp(row.start)} → ${stamp(row.end)} · ${dayCount(row.days)}</span></li>`).join(""))).join("")}</div>`
        : "<p>Choose another date pair or widen the period.</p>");
  };
  menu.onchange = () => {
    change(+menu.value);
    draw();
  };
  draw();
  return section;
}
const effects = [
  ["Confidentiality", "Access or disclosure"],
  ["Possession", "Possible exposure"],
  ["Availability", "Loss of access"],
  ["Integrity", "Unauthorised changes"],
  ["Unknown", "Effect unknown"],
];
export function effectSection(list, link, mode) {
  const section = document.createElement("section");
  section.className = "measure";
  const groups = effects.map(([value, label]) => [
    label,
    list.filter((r) => r.assessment.attributes.includes(value)),
  ]);
  const peak = Math.max(...groups.map(([, rows]) => rows.length));
  section.innerHTML = `<h2>Incidents by effect on data</h2><p>Each bar counts incidents. One incident can have several effects.</p>
 <div class="drill effects">${groups.map(([label, rows]) => bar(label, rows.length, peak, rows.map((r) => `<li><a href="${esc(link(r.id))}">${esc(r.organisation)}</a>${stamp(dayOf(r, mode))}<span>${esc(r.title)}</span></li>`).join(""))).join("")}</div><details class="explain"><summary>What these categories mean</summary><p>Possible exposure means the data may have been accessible to someone else. Access or disclosure means the evidence supports actual access or sharing. <a href="#method">See all definitions →</a></p></details>`;
  return section;
}

// The live report and the frozen edition share one clock and display format.
const stamp = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Singapore",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
export function shortStamp(value) {
  const date = new Date(value);
  return value && Number.isFinite(+date)
    ? stamp.format(date)
    : "No successful check";
}
export function scanStatus(health, now = Date.now()) {
  const checks = health?.checks ?? [];
  const passed = checks.filter((c) => c.ok === true && c.checked).length;
  const time = Date.parse(health?.completed);
  const hasTime = Number.isFinite(time);
  const deadline = hasTime
    ? time + 2 * (health.interval_hours || 4) * 3600000
    : null;
  const incomplete =
    !!health &&
    (!health.cycle_ok || !checks.length || passed !== checks.length);
  return {
    passed,
    total: checks.length,
    incomplete,
    deadline,
    older: deadline !== null && now !== null && now > deadline,
    stamp: hasTime ? shortStamp(time) + " SGT" : null,
  };
}
function issue({ incomplete, stamp }) {
  return [incomplete && "Incomplete scan", !stamp && "Scan time unavailable"]
    .filter(Boolean)
    .join(" · ");
}
// This warning belongs beside the results. A complete, recent scan needs no banner.
export function scanWarning(health) {
  const label = issue(scanStatus(health, null));
  return `<a class="scan-warning${label ? " scan-issue" : ""}" href="#sources">${label}<span class="scan-age">${label ? " · " : ""}Scan delayed</span> · Check sources ↗</a>`;
}
export function scannerFooter(health, id = "", live = false, nested = !!id) {
  const state = scanStatus(health, null);
  const base = nested ? "../index.html" : "";
  const label = issue(state);
  const ticks =
    state.stamp && state.total
      ? `<span class="check-bars" aria-hidden="true">${health.checks.map((c) => `<i${c.ok && c.checked ? "" : ' class="miss"'}></i>`).join("")}</span>`
      : "";
  const result = state.incomplete
    ? "Review incomplete scan"
    : !state.stamp
      ? "View source coverage"
      : `${state.passed} of ${state.total} checks passed`;
  return `<footer class="wrap site-footer"${nested ? " data-nested" : ""}>
    <div class="scan-row${label ? " scan-issue" : ""}" aria-live="polite"${state.deadline === null ? "" : ` data-deadline="${state.deadline}"`}>
    <div class="scan-info"><span class="site-status" role="status">Status unavailable</span>${live ? "" : `<b>Source scanner${state.incomplete ? " · Incomplete scan" : ""}</b>`}
    <span>${state.stamp ? `${live ? "Last scan" : "Snapshot"} · <time datetime="${new Date(health.completed).toISOString()}">${state.stamp}</time>` : "Scan time unavailable"}</span></div>
    <a class="scan-result" href="${base}#sources">${ticks}${result} ↗</a></div>
    ${state.deadline === null ? "" : `<noscript><p class="scan-limit">This snapshot does not refresh without JavaScript.</p></noscript>`}
    <nav class="foot-links" aria-label="Footer">
    <div><strong>Explore</strong>
      <a href="${base}#notices">Advice &amp; notices</a>
      <a href="${base}#guide">Breach guide</a>
      <a href="${base}#organisations">Organisations</a></div>
    <div><strong>Evidence</strong>
      <a href="${base}#sources">Sources &amp; coverage</a>
      <a href="${base}#archive">PDPC index</a>
      <a href="${base}#method">Methodology</a>
      <a href="${base}#newsroom">For journalists</a></div>
    <div><strong>Data</strong>
      <a href="${base}#data">Open data</a>
      <a href="${base}#releases">Dataset releases</a>
      <a href="${base}#api">API</a>
      <a href="${base}#research">Research</a></div>
    <div><strong>Project</strong>
      <a href="${base}#worklists">Contributor tasks</a>
      <a href="https://github.com/omniwave-ai/safesg">GitHub ↗</a>
      <a href="${nested ? "../" : ""}disclosures.xml">RSS feed</a></div>
    </nav>
    <div class="credit"><span>SafeSG · Independent project supported by 01 Digital</span>
    <a class="correction" href="${base}#contribute"${id ? ` data-record="${encodeURIComponent(id)}"` : ""}>Suggest a correction →</a></div>
  </footer>`;
}

import schedule from "../data/scan-schedule.json" with { type: "json" };
export const scanIntervalHours = schedule.interval_hours;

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
    ? time + 2 * (health.interval_hours || scanIntervalHours) * 3600000
    : null;
  // A feed can respond even when an individual article cannot be verified.
  const sourceGaps = passed !== checks.length;
  const incomplete =
    !!health && (!health.cycle_ok || !checks.length || sourceGaps);
  return {
    passed,
    total: checks.length,
    incomplete,
    sourceGaps,
    deadline,
    older: deadline !== null && now !== null && now > deadline,
    stamp: hasTime ? shortStamp(time) + " SGT" : null,
  };
}
export function scannerFooter(health, id = "", live = false, nested = !!id) {
  const state = scanStatus(health, null);
  const base = nested ? "../index.html" : "";
  const ticks =
    state.stamp && state.total
      ? `<span class="check-bars" aria-hidden="true">${health.checks.map((c) => `<i${c.ok && c.checked ? "" : ' class="miss"'}></i>`).join("")}</span>`
      : "";
  const result =
    state.incomplete || !state.stamp
      ? "Sources"
      : `${state.passed} of ${state.total} source checks passed`;
  return `<footer class="wrap site-footer"${nested ? " data-nested" : ""}>
    <div class="scan-row${state.sourceGaps || !state.stamp ? " scan-issue" : ""}" aria-live="polite"${state.deadline === null ? "" : ` data-deadline="${state.deadline}"`}>
    <div class="scan-info"><span class="site-status" role="status">Status unavailable</span>${live ? "" : `<b>${state.sourceGaps ? "Some sources unavailable" : "Source scanner"}</b>`}
    <span>${state.stamp ? `${live ? "Last scan" : "Snapshot"} · <time datetime="${new Date(health.completed).toISOString()}">${state.stamp}</time>` : "Scan time unavailable"}</span></div>
    <a class="scan-result" href="${base}#sources">${ticks}${result} ↗</a></div>
    ${state.deadline === null ? "" : `<noscript><p class="scan-limit">This snapshot does not refresh without JavaScript.</p></noscript>`}
    <nav class="foot-links" aria-label="Footer">
    <details open><summary>Browse</summary><div>
      <a href="${base}#register">Timeline</a>
      <a href="${nested ? "../" : ""}collections.html">Collections</a>
      <a href="${base}#organisations">Organisations</a>
      <a href="${base}#notices">Advice &amp; notices</a>
      <a href="${base}#guide">Breach guide</a>
      <a href="${base}#archive">PDPC index</a></div></details>
    <details open><summary>Research &amp; data</summary><div>
      <a href="https://breaches.01-digital.com/quarterly">SafeSG Quarterly</a>
      <a href="${base}#research">Research resources</a>
      <a href="${base}#method">Methodology</a>
      <a href="${base}#sources">Sources &amp; coverage</a>
      <a href="${base}#data">Open data</a>
      <a href="${base}#releases">Dataset releases</a>
      <a href="${base}#api">API</a></div></details>
    <details open><summary>Project</summary><div>
      <a href="${base}#about">About SafeSG</a>
      <a href="${base}#contribute">Contribute</a>
      <a href="${base}#worklists">Contributor tasks</a>
      <a href="${base}#newsroom">For journalists</a>
      <a href="https://github.com/omniwave-ai/safesg">GitHub ↗</a>
      <a href="${nested ? "../" : ""}disclosures.xml">RSS feed</a></div></details>
    </nav>
    <div class="credit"><span>SafeSG · Supported by <a href="https://01-digital.com/">01 Digital</a></span>
    ${id ? "" : `<a class="correction" href="${base}#contribute">Suggest a correction →</a>`}</div>
  </footer>`;
}

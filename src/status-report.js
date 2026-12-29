// Only the public source roster, timestamps and check outcomes cross this boundary.
// Candidate identifiers, text, URLs, errors and incident counts have no wire fields.
import schedule from "../data/scan-schedule.json" with { type: "json" };
import baseline from "../data/health.json" with { type: "json" };

function check(condition) {
  if (!condition) throw new Error("Invalid scan summary");
}
function time(value, end) {
  check(Number.isSafeInteger(value) && value > 0 && value <= end);
  return new Date(value).toISOString();
}
export function decodeReport(value, now = Date.now()) {
  check(Array.isArray(value) && value.length === 3);
  const [finished, cycle_ok, sources] = value;
  const completed = time(finished, now + 60000);
  check(typeof cycle_ok === "boolean");
  check(
    sources &&
      typeof sources === "object" &&
      !Array.isArray(sources) &&
      Object.keys(sources).length === baseline.checks.length,
  );
  const checks = baseline.checks.map(({ source, kind }) => {
    const row = sources[source];
    check(Array.isArray(row) && row.length === 3);
    const [attempt, success, ok] = row;
    const checked = attempt === null ? null : time(attempt, finished);
    const last_success =
      success === null ? null : time(success, attempt ?? finished);
    check(typeof ok === "boolean" && (!cycle_ok || ok));
    check(!ok || (checked !== null && checked === last_success));
    return { source, kind, checked, last_success, ok };
  });
  return {
    completed,
    cycle_ok,
    interval_hours: schedule.interval_hours,
    checks,
  };
}

// Cadence is deployment configuration. Keep the last signed result and its time.
export function currentSchedule(scan) {
  return scan == null ? null : { ...scan, interval_hours: schedule.interval_hours };
}

// Compare the immutable scan time, never the request time or the deployment time.
export function recordLatest(store, report) {
  const last = store.get("latest");
  if (last && last.completed >= report.completed) {
    return last.completed === report.completed &&
      JSON.stringify(currentSchedule(last)) === JSON.stringify(report)
      ? "duplicate"
      : "conflict";
  }
  store.put("latest", report);
  return "stored";
}

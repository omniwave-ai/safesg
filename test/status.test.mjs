import { test } from "node:test";
import assert from "node:assert/strict";
import { currentSchedule, decodeReport, recordLatest } from "../src/status-report.js";
import health from "../data/health.json" with { type: "json" };

const end = Date.parse(health.completed);
const first = health.checks[0].source;
test("A schedule change preserves the signed scan, its timestamp and retry semantics", () => {
  const expected = decodeReport(fixture(), end);
  const old = { ...expected, interval_hours: 4 };
  assert.deepEqual(currentSchedule(old), expected);
  assert.equal(old.interval_hours, 4);
  assert.equal(currentSchedule(null), null);
  const store = { get: () => old, put: () => assert.fail("unexpected write") };
  assert.equal(recordLatest(store, expected), "duplicate");
  assert.equal(recordLatest(store, { ...expected, cycle_ok: false }), "conflict");
});

function fixture() {
  return [
    end,
    true,
    Object.fromEntries(
      health.checks.map(({ source }) => [source, [end, end, true]]),
    ),
  ];
}
test("Status accepts the fixed source roster and projects public fields only", () => {
  const report = decodeReport(fixture(), end);
  assert.equal(report.completed, new Date(end).toISOString());
  assert.equal(report.interval_hours, 2);
  assert.equal(report.checks.length, health.checks.length);
  assert.deepEqual(Object.keys(report), [
    "completed",
    "cycle_ok",
    "interval_hours",
    "checks",
  ]);
  assert.deepEqual(Object.keys(report.checks[0]), [
    "source",
    "kind",
    "checked",
    "last_success",
    "ok",
  ]);
  const missed = fixture();
  missed[1] = false;
  missed[2][first] = [null, end - 1000, false];
  const c = decodeReport(missed, end).checks[0];
  assert.equal(c.last_success, new Date(end - 1000).toISOString());
  assert.equal(c.checked, null);
  assert.equal(c.ok, false);
});
test("Reject other fields, invalid times and inconsistent source results", () => {
  for (const change of [
    (a) => a.push("unreviewed"),
    (a) => a[2][first].push("unreviewed"),
    (a) => delete a[2][first],
    (a) => (a[2].other = []),
    (a) => (a[1] = "true"),
    (a) => (a[0] += 60001),
    (a) => (a[2][first] = [end + 1, end + 1, true]),
    (a) => (a[2][first] = [end, end - 1, true]),
    (a) => (a[2][first] = [null, null, true]),
    (a) => (a[2][first] = [end - 1, end, false]),
    (a) => (a[2][first] = [end, null, false]),
    (a) => (a[2][first] = ["unreviewed", null, true]),
  ]) {
    const a = fixture();
    change(a);
    assert.throws(() => decodeReport(a, end), /Invalid/);
  }
});
test("Delivery is idempotent and an old or changed retry cannot overwrite the latest run", () => {
  const map = new Map();
  const db = { get: (k) => map.get(k), put: (k, v) => map.set(k, v) };
  const a = decodeReport(fixture(), end);
  assert.equal(recordLatest(db, a), "stored");
  assert.equal(recordLatest(db, structuredClone(a)), "duplicate");
  assert.equal(recordLatest(db, { ...a, cycle_ok: false }), "conflict");
  const b = {
    ...a,
    completed: new Date(end + 1000).toISOString(),
    cycle_ok: false,
  };
  assert.equal(recordLatest(db, b), "stored");
  assert.equal(recordLatest(db, a), "conflict");
  assert.deepEqual([...map.values()], [b]);
});

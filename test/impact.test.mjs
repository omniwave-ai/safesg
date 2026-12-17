import assert from "node:assert/strict";
import test from "node:test";
import { records, release } from "../scripts/load.mjs";
import { checkProfile } from "../scripts/profiles.mjs";
import { bandFor, derive, bands, levels, exposures } from "../src/impact.js";
import { viewRows } from "../src/impact-view.js";
import { impactCSV, dayOf } from "../src/model.js";
import { compare } from "../scripts/compare.mjs";

const get = (id) => records.find((r) => r.id === "SG-" + id);
test("Scale boundaries and non-person units are explicit", () => {
  for (const [i, [name, min]] of bands.slice(0, -1).entries()) {
    assert.equal(bandFor(min), name);
    if (i > 0) assert.equal(bandFor(min - 1), bands[i - 1][0]);
  }
  for (const n of [null, NaN, 0, -1, 0.5, Infinity])
    assert.equal(bandFor(n), "Unknown");
  const r = get("2008");
  const scale = (unit, qualifier = "exact", value = 1500000) =>
    derive({ ...r, impact: { ...r.impact, unit, qualifier, value } }).scale;
  for (const unit of [
    "sessions",
    "accounts",
    "users",
    "bookings",
    "customers at risk",
    "records",
  ])
    assert.equal(scale(unit).people, null);
  for (const q of ["up to", "possibly"])
    assert.equal(scale("people", q).people, null);
  assert.equal(scale("people", "at least", 500).people, null);
  assert.equal(scale("people", "at least").band, "Mass");
});
test("Published subgroups, possible exposure and operational effects remain distinct", () => {
  for (const [id, people, reported] of [
    ["3122", 1, 2780000],
    ["1297", 73, 3000],
    ["2008", 1500000, 1500000],
  ]) {
    const r = get(id);
    assert.equal(r.impact.value, reported);
    assert.equal(r.profile.scale.people, people);
  }
  assert.equal(get("2031").profile.scale.people, null);
  assert.equal(get("2031").profile.facts.suppliers.length, 3);
  assert.equal(get("2008").profile.severity, "Very high");
  const payroll = get("5240");
  assert(payroll.information.includes("Bank details"));
  assert(payroll.information.includes("Identity documents"));
  assert.equal(payroll.profile.severity, "Very high");
  assert.equal(get("1297").profile.severity, "Unassessed");
  assert.equal(get("5144").profile.severity, "Unassessed");
  for (const r of records) {
    const p = r.profile;
    if (
      ["Possible exposure", "Loss of access", "Unknown", "Alteration"].includes(
        p.exposure,
      ) ||
      r.status === "Reported"
    )
      assert.equal(p.severity, "Unassessed");
    if (p.severity === "Unassessed") assert.equal(p.possible, null);
  }
});
test("Each incident contributes to one cell and one principal exposure", () => {
  const rows = viewRows(records, "all", "");
  assert.equal(rows.length, records.length);
  assert.equal(new Set(rows.map((r) => r.id)).size, rows.length);
  assert.equal(impactCSV(records).split("\r\n").length, rows.length + 2);
  assert(
    rows.every(
      (r) =>
        levels.includes(r.profile.severity) &&
        bands.some(([k]) => k === r.profile.scale.band) &&
        exposures.includes(r.profile.exposure),
    ),
  );
  for (const mode of ["news", "pdpc", "all"]) {
    const list = viewRows(records, mode, "");
    const dates = list.map((r) => dayOf(r, mode) || r.regulatory.published);
    assert.deepEqual(dates, dates.slice().sort().reverse());
    assert.deepEqual(
      viewRows(records, mode, list[0].sector),
      list.filter((r) => r.sector === list[0].sector),
    );
  }
  if (release.version === "2026-12-14.15") {
    assert.deepEqual(
      levels.map((l) => rows.filter((r) => r.profile.severity === l).length),
      [2, 109, 134, 21, 136],
    );
    assert.equal(rows.filter((r) => r.profile.scale.people).length, 238);
    assert.equal(
      rows.filter(
        (r) => r.profile.scale.people && r.profile.severity !== "Unassessed",
      ).length,
      191,
    );
    assert.equal(rows.filter((r) => r.profile.facts.suppliers).length, 25);
    assert.equal(
      rows.flatMap((r) => r.profile.facts.suppliers || []).length,
      28,
    );
  }
});
test("An altered classification, unlisted citation or silent profile change fails review", () => {
  const r = get("3122"),
    bad = structuredClone(r);
  bad.profile.severity = "Low";
  assert.throws(() => checkProfile(bad, release.through), /stale/);
  assert.throws(
    () => compare([r], [bad], release.version),
    /revision for profile/,
  );
  bad.profile.facts.people.source = "https://example.invalid/";
  bad.profile = derive(bad, bad.profile.facts);
  assert.throws(() => checkProfile(bad, release.through), /unlisted/);
});

test("Scope follows people, units and markets in the cited source", () => {
  if (release.version !== "2026-12-14.15") return;
  assert.equal(get("5197").impact.scope, "Regional");
  assert.equal(get("5197").profile.scale.people, 2760000);
  assert.equal(get("5203").profile.scale.people, 6241);
  assert.equal(get("5203").figures[0].value, 98);
  assert.equal(get("3261").profile.scale.people, 39);
  assert.equal(get("3261").figures[0].value, 750);
  assert.equal(get("5278").profile.scale.people, 1);
  assert.equal(get("5278").impact.unit, "letters");
  assert.equal(get("3287").profile.scale.people, null);
  assert.equal(get("5296").profile.severity, "Unassessed");
  assert.equal(get("5296").profile.exposure, "Loss of access");
  assert.equal(get("0009").profile.exposure, "Copied or taken");
  assert.equal(get("0009").profile.scale.people, null);
});
test("The 2019 customer count stays with the earlier Love, Bonito incident", () => {
  if (release.version !== "2026-12-14.15") return;
  const older = get("3225");
  assert.equal(older.profile.scale.people, 5561);
  assert.deepEqual(
    older.figures.map((f) => f.value),
    [4817, 188, 556, 4474],
  );
  for (const [id, date] of [
    ["0026", "2026-07-30"],
    ["0021", "2026-11-03"],
  ]) {
    const r = get(id);
    assert.equal(r.disclosed, date);
    assert.equal(r.profile.scale.people, null);
    assert.equal(r.profile.severity, "Unassessed");
    assert(
      r.sources.some(
        (s) =>
          s.role === "Organisation notice" &&
          s.url === r.profile.facts.scope_note.source,
      ),
    );
  }
  assert.equal(get("0021").profile.exposure, "Copied or taken");
});

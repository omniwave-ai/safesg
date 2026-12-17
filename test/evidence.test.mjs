import assert from "node:assert/strict";
import test from "node:test";
import {
  records,
  release,
  validate,
  health,
  verifyHealth,
} from "../scripts/load.mjs";
import { claims, intervals, timings } from "../src/claims.js";
import { healthHTML } from "../src/insights.js";
import { compare, checkCorrections } from "../scripts/compare.mjs";
import { evidenceCSV, revisionsCSV } from "../src/model.js";
const record = (id) => structuredClone(records.find((r) => r.id === id));

test("A correction release keeps existing identities, evidence and a narrow file scope", () => {
  const row = record("SG-0006");
  const revised = structuredClone(row);
  const edition = "2026-12-16.99";
  revised.summary += " Additional verified detail.";
  revised.revisions.push({
    edition,
    field: "summary",
    reason: "Test",
    source: row.sources[0].url,
  });
  const files = ["data/release.json", "data/incidents/SG-0006.json"];
  const check = (rows, extra = []) =>
    checkCorrections([row], rows, edition, [...files, ...extra]);
  check([revised]);
  assert.throws(() => check([row]), /No material changes/);
  assert.throws(() => check([revised, record("SG-0001")]), /count changed/);
  assert.throws(
    () => check([{ ...revised, uuid: "different" }]),
    /existing incident/,
  );
  assert.throws(() => check([{ ...revised, sources: [] }]), /source removed/);
  assert.throws(
    () => check([{ ...revised, revisions: row.revisions }]),
    /sourced revision/,
  );
  assert.throws(
    () => check([revised], ["src/worker.js"]),
    /Unexpected release file/,
  );
});

test("An undated supporting document can give context without supplying an event date or population", () => {
  const r = record("SG-0006");
  const source = {
    publisher: "Nature Society (Singapore)",
    url: "https://nss.org.sg/download/6464/#page=10",
    published: null,
    role: "Supporting document",
    scope: "The annual report names the month only.",
  };
  r.sources.push(source);
  validate([r]);
  assert.equal(
    claims(r).filter((c) => c.url === source.url)[0].key,
    "supporting_document",
  );
  assert(evidenceCSV([r]).includes("supporting_document"));
  assert(!evidenceCSV([r]).includes("null"));
  for (const change of [
    (x) => {
      x.citations.disclosed = source.url;
    },
    (x) => {
      x.citations.impact = source.url;
    },
    (x) => {
      x.sources.at(-1).date_basis = "Page updated";
    },
    (x) => {
      x.sources.at(-1).role = "Issuer filing";
    },
    (x) => {
      x.sources.at(-1).published = "2020-01-01";
    },
    (x) => {
      delete x.sources.at(-1).scope;
    },
  ]) {
    const copy = structuredClone(r);
    change(copy);
    assert.throws(() => validate([copy]));
  }
});

test("Citations track existing, dated facts and each distinct population", () => {
  const r = record("SG-0006");
  assert.notEqual(r.citations.impact, r.citations.disclosed);
  for (const mutate of [
    (r) => delete r.citations.impact,
    (r) => (r.citations.discovered = r.sources[0].url),
    (r) => (r.citations.impact = "https://example.org/unlisted"),
    (r) => (r.sources[0].published = "2010-01-01"),
    (r) => (r.figures[0].source = "https://example.org/another"),
    (r) => r.figures.push({ ...r.figures[0], value: 1 }),
    (r) => delete r.impact.scope,
    (r) => delete r.assessment,
    (r) =>
      (r.sources[0] = {
        ...r.sources[0],
        role: "Listing metadata",
        scope: "Metadata alone",
      }),
  ]) {
    const copy = structuredClone(r);
    mutate(copy);
    assert.throws(() => validate([copy]));
  }
  const t = record("SG-2031");
  assert.equal(t.impact, null);
  assert.deepEqual(
    claims(t)
      .filter((c) => c.key === "figure")
      .map((c) => c.value),
    [8200, 3000, 1300],
  );
  assert.equal(new Set(t.figures.map((f) => f.source)).size, 3);
});
test("All incident-level, supplemental and dated claims can be traced through the CSV", () => {
  const rows = records.flatMap(claims);
  assert.equal(evidenceCSV(records).split("\r\n").length, rows.length + 2);
  assert.equal(
    revisionsCSV(records).split("\r\n").length,
    records.flatMap((r) => r.revisions || []).length + 2,
  );
  if (release.version === "2026-12-14.15") {
    assert.equal(rows.length, 6065);
    const multi = records.filter((r) => r.sources.length > 1);
    assert.equal(multi.length, 143);
    assert(multi.every((r) => r.geography.comparisons.length > 0));
    assert.equal(multi.flatMap((r) => r.geography.comparisons).length, 182);
    assert.equal(rows.filter((c) => c.key === "impact").length, 323);
    assert.equal(rows.filter((c) => c.key === "figure").length, 104);
    assert.equal(records.flatMap((r) => r.revisions || []).length, 1802);
  }
});
test("Follow-ups can postdate the frozen timeline without moving the disclosure", () => {
  const r = record("SG-0004");
  if (release.version === "2026-12-14.15") {
    assert.equal(r.disclosed, "2026-12-10");
    assert.equal(r.updates[0].date, "2026-12-15");
    assert.equal(r.notified, null);
    assert.equal(timings([r], 0).median, 4);
  }
  const future = "2999-01-01";
  assert.throws(() => validate([{ ...r, disclosed: future }]));
  r.updates.push({ date: future, text: "Later", source: r.sources[0].url });
  assert.throws(() => validate([r]), /past update cutoff/);
});
test("Follow-up reporting is dated, distinct and cannot support an earlier timeline fact", () => {
  const r = record("SG-0004");
  // Exercise the original day boundary even after later reports enter the public register.
  const edition = {
    ...release,
    through: "2026-12-14",
    updates_through: "2026-12-15",
  };
  validate([r], edition);
  const links = r.updates[0].reporting;
  assert.equal(links.length, 2);
  assert.deepEqual(
    claims(r)
      .filter((c) => c.key === "update_reporting")
      .map((c) => c.url),
    links,
  );
  for (const change of [
    (r) => r.updates[0].reporting.pop(),
    (r) => r.updates[0].reporting.push(links[0]),
    (r) => r.updates[0].reporting.push(r.updates[0].source),
    (r) => r.updates[0].reporting.push("https://example.org/other"),
    (r) => (r.citations.impact = links[0]),
    (r) => (r.sources.find((s) => s.url === links[0]).published = "2026-12-16"),
    (r) => (r.sources.find((s) => s.url === links[0]).published = "2026-12-14"),
  ]) {
    const sample = structuredClone(r);
    change(sample);
    assert.throws(() => validate([sample], edition));
  }
});
test("Primary notices distinguish page updates, disclosure and detection", () => {
  const parking = record("SG-0001");
  const page = parking.sources.find(
    (s) => s.url === parking.citations.occurred,
  );
  assert.equal(page.date_basis, "Page updated");
  assert.notEqual(parking.citations.impact, page.url);
  assert(
    evidenceCSV([parking]).includes(
      '"Parking.sg","","https://www.parking.sg/","2026-12-14"',
    ),
  );
  parking.citations.disclosed = page.url;
  assert.throws(() => validate([parking]), /page update cannot establish/);
  const home = record("SG-2030");
  assert.equal(timings([home], 0).median, 6);
  assert.deepEqual(home.assessment.attributes, ["Availability"]);
  assert.equal(home.notified, null);
  assert.equal(home.citations.discovered, home.citations.disclosed);
});
test("Calendar intervals handle same-day, missing, reversed and even-sized samples", () => {
  const base = {
    id: "test",
    organisation: "Fixture",
    discovered: "2024-02-29",
  };
  let m = timings(
    [
      base,
      { ...base, disclosed: "2024-02-29T23:50:00+08:00" },
      { ...base, disclosed: "2024-03-01T00:01:00+08:00" },
      { ...base, disclosed: "2024-02-28" },
    ],
    0,
  );
  assert.deepEqual(
    [m.median, m.earlier, m.missing, m.measured.length],
    [0.5, 1, 1, 2],
  );
  assert.equal(timings([base], 0).median, null);
  for (const [i] of intervals.entries()) {
    const sample = timings(records, i);
    assert.equal(
      sample.measured.length + sample.missing + sample.earlier,
      records.length,
    );
    assert.deepEqual(
      sample.bands.flatMap((b) => b.rows.map((r) => r.id)).sort(),
      sample.measured.map((r) => r.id).sort(),
    );
  }
  const all = timings(
    records.filter((x) => x.disclosed),
    0,
  );
  if (release.version === "2026-12-14.15")
    assert.deepEqual(
      [all.measured.length, all.missing, all.median],
      [32, 84, 7],
    );
});
test("Names in every duration band use the latest end date, then start date and stable ID", () => {
  const sample = [
    ["SG-0004", "2026-01-01", "2026-01-05"],
    ["SG-0003", "2026-03-01", "2026-03-08"],
    ["SG-0001", "2026-03-02", "2026-03-08"],
    ["SG-0002", "2026-03-02", "2026-03-08"],
    ["SG-0005", "2026-01-30", "2026-02-03"],
  ];
  for (const [i, [from, to]] of intervals.entries()) {
    const rows = sample.map(([id, a, b]) => ({ id, [from]: a, [to]: b }));
    for (const input of [rows, [...rows].reverse()]) {
      const { bands, median, measured } = timings(input, i);
      assert.equal(median, 6);
      assert.deepEqual(
        measured.map((r) => r.days),
        [4, 4, 6, 6, 7],
      );
      assert.deepEqual(
        bands.flatMap((b) => b.rows.map((r) => r.id)),
        ["SG-0001", "SG-0002", "SG-0003", "SG-0005", "SG-0004"],
      );
    }
  }
});
test("The public health snapshot excludes private fields and visibly ages", () => {
  assert.throws(() => verifyHealth({ ...health, items: [] }));
  const fail = structuredClone(health);
  fail.cycle_ok = true;
  fail.checks[0].ok = false;
  assert.throws(() => verifyHealth(fail));
  const now = Date.parse(health.completed);
  assert(!healthHTML(health, now).includes('class="stale"'));
  assert(!healthHTML(health, now + 8 * 3600000 + 1).includes('class="stale"'));
  assert(
    healthHTML(health, now + 8 * 3600000 + 1, true).includes('class="stale"'),
  );
  assert.throws(() =>
    verifyHealth({
      ...health,
      checks: [{ ...health.checks[0], error: "private" }],
    }),
  );
});
test("Comparison preserves IDs and prior corrections, and requires a new reason", () => {
  const row = record("SG-0031");
  const changed = { ...row, status: "Reported" };
  for (const x of [
    [],
    [changed],
    [{ ...row, uuid: "reassigned" }],
    [{ ...row, revisions: [] }],
  ]) {
    assert.throws(() => compare([row], x, release.version));
  }
  changed.revisions = [
    ...row.revisions,
    {
      field: "status",
      edition: release.version,
      reason: "Updated evidence",
      source: row.sources[0].url,
    },
  ];
  assert.deepEqual(
    compare([row], [changed, record("SG-0004")], release.version),
    { added: 1, changed: 1, unchanged: 0 },
  );
});

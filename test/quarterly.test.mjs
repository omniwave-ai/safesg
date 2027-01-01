import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  quarterly,
  quarterDates,
  snapshot,
  planDrafts,
  briefCSV,
  briefHTML,
  drafts,
} from "../scripts/quarterly.mjs";
import { singaporeDay } from "../src/advisories.js";
import briefs from "../data/briefs.json" with { type: "json" };

test("A frozen quarter separates duplicate publications, later outcomes and unknown incident dates", () => {
  const reg = {
    published: "2024-02-29",
    publication_url: "https://example.org/result",
  };
  const record = (id, disclosed, regulatory) => ({
    id,
    organisation: "Example",
    disclosed,
    regulatory,
    citations: {
      disclosed: disclosed ? "https://example.org/notice" : undefined,
    },
  });
  const records = [
    record("A", "2024-01-01T00:00:00+08:00", reg),
    record("B", null, reg),
    record("C", "2023-12-31", reg),
    record("D", "2024-03-31T23:59:59+08:00", null),
    record("E", "2024-04-01", null),
  ];
  const release = { version: "2024-04-01.1", through: "2024-04-01" };
  const r = quarterly(records, release, "2024-Q1");
  assert.equal(r.disclosures, 2);
  assert.equal(r.fallbacks, 1);
  assert.equal(r.pdpc_ids, 3);
  assert.equal(r.publications, 1);
  assert.equal(r.overlap, 1);
  assert.equal(r.listings, 3);
  assert.equal(r.unknown, 3);
  assert.equal(r.items.length, 4);
  assert.equal(r.items.find((r) => r.id === "C").in_timeline, false);
  assert.deepEqual(
    r.counts.map((m) => m.total),
    [1, 1, 1],
  );
  assert.throws(() =>
    quarterly(records, { ...release, through: "2024-03-30" }, "2024-Q1"),
  );
  assert.throws(() => quarterDates("2024-Q9"));
  assert.throws(() => snapshot("../../draft", "2024-Q1"));
});

test("The private scanner waits until the quarter closes in Singapore and the dataset is current", () => {
  const published = [{ quarter: "2026-Q3" }];
  const at = Date.parse("2026-12-31T16:00:00Z");
  const release = { through: "2026-12-30" };
  assert.deepEqual(planDrafts(singaporeDay(at - 1), release, published), []);
  assert.deepEqual(planDrafts(singaporeDay(at), release, published), [
    { quarter: "2026-Q4", ready: false },
  ]);
  assert.deepEqual(
    planDrafts("2027-04-02", { through: "2027-03-31" }, published),
    [
      { quarter: "2026-Q4", ready: true },
      { quarter: "2027-Q1", ready: true },
    ],
  );
  assert.deepEqual(
    planDrafts("2027-01-01", release, [...published, { quarter: "2026-Q4" }]),
    [],
  );
});

test("Q3 reproduces the monthly counts and keeps the direct evidence links", () => {
  const entry = briefs.find((b) => b.quarter === "2026-Q3");
  const r = snapshot(entry.edition, entry.quarter);
  assert.deepEqual(
    r.counts.map((c) => [c.disclosed, c.fallbacks]),
    [
      [2, 1],
      [0, 1],
      [3, 4],
    ],
  );
  assert.deepEqual(
    [r.disclosures, r.reported, r.publications, r.listings, r.overlap],
    [5, 1, 6, 11, 0],
  );
  const html = briefHTML(r, entry, "");
  for (const row of r.items) {
    assert.ok(html.includes(row.disclosure_source || row.pdpc_source));
    if (!row.in_disclosures) assert.ok(row.pdpc_notified < r.start);
  }
  assert.equal(briefCSV(r).trimEnd().split("\r\n").length, 12);
  assert.ok(html.includes("/releases/" + entry.edition + "/incidents.json"));
  const original = snapshot("2026-12-16.6", "2026-Q3");
  const corrected = snapshot("2026-12-16.7", "2026-Q3");
  assert.deepEqual([original.started, corrected.started], [1, 2]);
  assert.deepEqual(original.counts, corrected.counts);
  assert.equal(
    corrected.items.find((r) => r.id === "SG-0025").listed,
    "2026-09-07",
  );
  assert.ok(html.includes('href="2026-12-16.6/2026-q3.csv"'));
});

test("An eligible quarter regenerates in a private folder only, with identical retry output", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "safesg-brief-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const release = { version: "2026-12-16.6", through: "2026-12-16" };
  const plan = drafts("2026-10-01", dir, [], release);
  assert.deepEqual(plan, [{ quarter: "2026-Q3", ready: true }]);
  const files = fs.readdirSync(path.join(dir, "2026-Q3"));
  assert.equal(files.length, 2);
  const before = files.map((f) =>
    fs.readFileSync(path.join(dir, "2026-Q3", f), "utf8"),
  );
  drafts("2026-10-01", dir, [], release);
  assert.deepEqual(
    files.map((f) => fs.readFileSync(path.join(dir, "2026-Q3", f), "utf8")),
    before,
  );
});

test("Q4 2026 distinguishes publication, exposure status and incident dates", () => {
  const copy = briefs.find(b => b.quarter === "2026-Q4");
  const r = snapshot(copy.edition, copy.quarter);
  assert.deepEqual([r.items.length, r.listings, r.disclosures, r.reported, r.publications,
    r.overlap, r.started, r.unknown], [52,51,46,13,7,1,7,40]);
  const html = briefHTML(r,copy,"");
  assert.equal(html.match(/class="brief-entry"/g).length,51);
  assert.equal(html.match(/<span>Reported ·/g).length,13);
  assert.match(html,/How 52 records become 51 listings/);
  assert.match(html,/2026-q4.zip/);
  assert.doesNotMatch(html,/Draft for review|noindex|\?\./);
});

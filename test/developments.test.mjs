import test from "node:test";
import assert from "node:assert/strict";
import { records, release } from "../scripts/load.mjs";
import { checkNewsroom, followupBrief } from "../scripts/newsroom.mjs";
import { changes, developments, profileSummary } from "../src/developments.js";
import { timelineRow } from "../src/catalogue.js";
import { listingDate } from "../src/model.js";
import entries from "../src/newsroom.json" with { type: "json" };

test("Every follow-up is sourced, dated after listing and consistent with the compact homepage", () => {
  for (const r of records) {
    const brief = followupBrief(r);
    const rows = changes(r);
    assert.deepEqual(
      changes(timelineRow(r)).map((x) => x.title),
      rows.map((x) => x.title),
    );
    for (const u of rows) {
      assert(u.date > listingDate(r));
      assert(r.sources.some((s) => s.url === u.source));
    }
    assert.equal(
      rows.filter((u) => u.decision).length,
      Number(!!brief.decision),
    );
  }
  const all = records.flatMap(changes);
  const expected =
    all.filter((u) => !u.decision).length +
    new Set(all.filter((u) => u.decision).map((u) => u.source)).size;
  const html = developments(records, true, {});
  assert.equal(html.match(/class="dispatch"/g).length, expected);
  assert(!html.includes("undefined"));
});
test("A later update or decision cannot ship without editorial review", () => {
  for (const [id, key] of [
    ["SG-0001", "developments"],
    ["SG-2022", "decision"],
  ]) {
    const group = records.filter(
      (r) => r.organisation === records.find((x) => x.id === id).organisation,
    );
    const copy = structuredClone(entries);
    delete copy[id][key];
    assert.throws(
      () => checkNewsroom(group, release.through, copy),
      /editorial review/,
    );
  }
});
test("A new organisation comparison needs distinct labels and an overview", () => {
  const rows = records.filter((r) => r.organisation === "MyRepublic");
  for (const key of ["overview", "topic"]) {
    const copy = structuredClone(entries);
    for (const r of rows) delete copy[r.id][key];
    assert.throws(
      () => checkNewsroom(rows, release.through, copy),
      /editorial review/,
    );
  }
  const html = profileSummary(rows);
  assert.match(html, />3 days</);
  assert.match(html, />—</);
  assert.match(html, /A dash means/);
  assert.doesNotMatch(profileSummary(rows.slice(0, 1)), /response-table/);
  assert.match(html, /S\$60,000 fine/);
});

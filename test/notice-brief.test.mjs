import assert from "node:assert/strict";
import test from "node:test";
import {
  noticeSample,
  buildNoticeBrief,
  noticeBriefPath,
} from "../scripts/notice-brief.mjs";
test("The public self-check stays reproducible after the Atlas and Drinkies contact corrections", () => {
  const a = noticeSample();
  const b = noticeSample("2026-12-19.4");
  assert.deepEqual(
    [a.start, a.end, a.reviewed, a.help, a.action],
    ["2026-11-22", "2026-12-19", 19, 12, 18],
  );
  assert.equal(b.help, 13);
  assert.deepEqual(
    a.rows.map((x) => x.id),
    b.rows.map((x) => x.id),
  );
  assert.deepEqual(
    b.rows
      .filter((r, i) => r.review.help !== a.rows[i].review.help)
      .map((r) => r.id)
      .sort(),
    ["SG-0006", "SG-0048"],
  );
  const files = {};
  buildNoticeBrief((name, text) => (files[name] = text), "");
  const html = files[noticeBriefPath + ".html"];
  for (const row of a.rows)
    assert.ok(html.includes("/releases/" + a.version + "/incidents/" + row.id));
  assert.match(html, /include our own suggestions/);
  assert.equal(files[noticeBriefPath + ".csv"].trim().split("\n").length, 20);
});

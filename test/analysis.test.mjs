import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { analysis } from "../src/analysis.js";
import { readingLinks, columns } from "../src/patterns.js";
import november from "../scripts/analysis/singapore-breaches-november-2026.mjs";

test("Patterns links to the newest analysis and keeps Quarterly separate", () => {
  const latest = analysis
    .map((s) => s.date)
    .sort()
    .at(-1);
  assert.equal(analysis[0].date, latest);
  assert(readingLinks().includes('href="/analysis/' + analysis[0].slug + '"'));
  assert(readingLinks().includes('href="/quarterly"'));
  assert(
    readingLinks(true).includes(
      'href="analysis/' + analysis[0].slug + '.html"',
    ),
  );
});

test("The November analysis chart and incident dates match the saved edition", () => {
  const snapshot = JSON.parse(
    gunzipSync(readFileSync("data/editions/2026-12-29.2.json.gz")),
  );
  const { records } = JSON.parse(snapshot["incidents.json"]);
  const inMonth = (month) =>
    records.filter((r) => r.disclosed?.startsWith("2026-" + month));
  const months = ["Jul", "Aug", "Sep", "Oct", "Nov"];
  const values = months.map((label, i) => [
    label,
    inMonth(String(7 + i).padStart(2, "0")).length,
  ]);
  assert(november.includes(columns(values)));
  assert.equal(inMonth("11").length, 12);
  assert.deepEqual(
    inMonth("11")
      .filter((r) => r.occurred)
      .map((r) => r.id),
    ["SG-0014"],
  );
  const atlas = records.find((r) => r.id === "SG-0006");
  assert.equal(atlas.occurred, "2026-11-27");
  assert.equal(atlas.disclosed.slice(0, 10), "2026-12-09");
});

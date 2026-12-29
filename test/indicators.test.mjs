import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { buildIndicators } from "../scripts/indicators.mjs";
import { localFinding, widerContext } from "../src/patterns.js";
import data from "../data/indicators.json" with { type: "json" };

test("November finding distinguishes reported exposure and excludes the open month", () => {
  const snapshot = JSON.parse(
    gunzipSync(readFileSync("data/editions/2026-12-29.2.json.gz")),
  );
  const { records, release } = JSON.parse(snapshot["incidents.json"]);
  const feature = localFinding(records, release);
  assert.match(feature, /8 of 12 disclosures/);
  assert.match(feature, /unconfirmed in 2 of the 8/);
  assert.equal((feature.match(/<li>/g) || []).length, 8);
  assert.match(feature, /Only one of the 12/);
  assert.match(feature, /November 2026/);
  assert.doesNotMatch(feature, /SG-0006/);
  assert.match(widerContext(true), /global-indicators.html/);
});
test("Indicator exports include every period, preserve distinct units and link the original reports", () => {
  const files = {};
  buildIndicators(
    (name, content) => (files[name] = content),
    () => "",
    "",
    "",
    "",
  );
  const page = files["global-indicators.html"];
  const csv = files["global-indicators.csv"];
  const count =
    Object.keys(data.cve.values).length +
    Object.keys(data.kev.values).length +
    data.apwg.length * 3 +
    data.dbir.length;
  assert.equal(csv.trim().split("\n").length, count + 1);
  assert.match(csv, /"2026-11","17241","count"/);
  assert.match(csv, /"2026-11","44","count"/);
  assert.match(csv, /"2026-09","398472","count"/);
  assert.match(csv, /"2026","48","percent"/);
  assert.equal((page.match(/class="gi-plot"/g) || []).length, 4);
  for (const s of [...data.apwg, ...data.dbir, data.cve, data.kev, data.vcdb])
    assert(page.includes(s.source));
  assert(data.vcdb.distinct <= data.vcdb.rows);
  for (const q of data.apwg) assert.equal(Object.keys(q.months).length, 3);
});

test("Each study year has one visible label in the Verizon chart", () => {
  const files = {};
  buildIndicators(
    (name, content) => (files[name] = content),
    () => "",
    "",
    "",
    "",
  );
  const chart = files["global-indicators.html"]
    .split('id="partners"')[1]
    .split("</figure>")[0];
  for (const { year } of data.dbir)
    assert.equal(chart.split(">" + year + "</span>").length, 2);
});

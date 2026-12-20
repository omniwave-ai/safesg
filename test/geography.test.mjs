import test from "node:test";
import assert from "node:assert/strict";
import { records, release, validate } from "../scripts/load.mjs";
import { footprint, measures, localFigures } from "../src/geography.js";
import { geographyCSV } from "../src/model.js";
const record = (id) =>
  structuredClone(records.find((r) => r.id === "SG-" + id));
test("Every incident is covered once in each scope distribution and every figure has evidence", () => {
  for (const r of records) {
    const { scope, population_scope } = footprint(r);
    assert.equal(scope, r.geography.scope);
    assert.equal(population_scope, r.geography.population_scope);
    assert.equal(scope === "Undisclosed", !measures(r).length);
    assert.equal(
      !r.profile.scale.people,
      ["Other figures only", "Undisclosed"].includes(population_scope),
    );
    for (const m of measures(r))
      assert(r.sources.some((s) => s.url === m.source));
  }
  assert.equal(
    geographyCSV(records).split("\r\n").length,
    records.reduce((n, r) => n + Math.max(1, measures(r).length), 2),
  );
  if (release.version === "2026-12-14.15") {
    const dist = (field) =>
      Object.fromEntries(
        [...new Set(records.map((r) => r.geography[field]))].map((v) => [
          v,
          records.filter((r) => r.geography[field] === v).length,
        ]),
      );
    assert.deepEqual(dist("population_scope"), {
      "Singapore-specific": 6,
      "Singapore service": 97,
      Regional: 3,
      Global: 1,
      "Multiple markets": 2,
      Unknown: 129,
      "Other figures only": 112,
      Undisclosed: 52,
    });
    assert.deepEqual(dist("scope"), {
      "Singapore-specific": 9,
      "Singapore service": 123,
      Regional: 4,
      Global: 2,
      "Multiple markets": 3,
      Unknown: 209,
      Undisclosed: 52,
    });
  }
});
test("A second incident, country of storage and number of accounts do not inherit people counts", () => {
  if (release.version !== "2026-12-14.15") return;
  assert.equal(localFigures(record("3225"))[0].value, 4474);
  const registry = record("2010");
  assert.equal(localFigures(registry)[0].value, 5400);
  assert.equal(localFigures(registry)[0].scope, "Singapore-specific");
  assert.equal(measures(registry)[0].value, 14200);
  assert.equal(record("3225").profile.scale.people, 5561);
  assert.equal(record("0026").geography.scope, "Undisclosed");
  assert.equal(record("0021").geography.scope, "Undisclosed");
  assert.equal(record("5294").geography.scope, "Singapore-specific");
  assert.equal(record("5294").profile.scale.people, null);
  assert.equal(record("5296").geography.scope, "Singapore service");
  assert.equal(record("3179").geography.population_scope, "Regional");
  assert.equal(record("4179").geography.population_scope, "Multiple markets");
  assert.equal(localFigures(record("4179"))[0].unit, "accounts");
  assert.equal(record("3378").geography.population_scope, "Global");
  assert.equal(record("5132").geography.population_scope, "Other figures only");
  assert.equal(record("5164").geography.population_scope, "Singapore service");
});
test("Stale geography, missing scope, duplicate sources and unlisted comparisons fail closed", () => {
  for (const change of [
    (r) => delete r.geography,
    (r) => (r.geography.scope = "Global"),
    (r) => (r.geography.population_scope = "Undisclosed"),
    (r) => delete r.figures[0].scope,
    (r) => (r.geography.comparisons[0].source = r.geography.source),
    (r) => (r.geography.comparisons[0].source = "https://example.org/foreign"),
    (r) =>
      r.geography.comparisons.push({
        ...r.geography.comparisons[0],
        note: "A supposed second source.",
      }),
  ]) {
    const r = record("3225");
    change(r);
    assert.throws(() => validate([r]));
  }
});

import { overviewScope, populationText } from "../src/geography.js";
test("The overview separates local service, wider footprint and missing headcounts", () => {
  assert.equal(
    overviewScope("Other figures only"),
    overviewScope("Undisclosed"),
  );
  assert.equal(overviewScope("Regional"), overviewScope("Global"));
  assert.notEqual(
    overviewScope("Singapore service"),
    overviewScope("Singapore-specific"),
  );
  assert.notEqual(overviewScope("Unknown"), overviewScope("Undisclosed"));
  if (release.version !== "2026-12-14.15") return;
  assert.equal(record("5197").profile.scale.people, 2760000);
  assert.equal(localFigures(record("5197"))[0].unit, "accounts");
  assert.equal(localFigures(record("5197"))[0].value, 400000);
  assert.equal(record("2019").geography.population_scope, "Singapore service");
  assert.equal(record("5198").geography.population_scope, "Unknown");
  assert.equal(
    populationText(record("5198"), true),
    "about 1.46 million people",
  );
  assert.equal(populationText(record("5198")), "1,457,637 people");
  assert.equal(records.filter((r) => r.geography.population_group).length, 191);
  assert(
    records
      .filter((r) => r.geography.population_scope === "Unknown")
      .every((r) => r.geography.population_group),
  );
  const noCount = record("0026");
  noCount.geography.population_group = "Affected customers";
  assert.throws(() => validate([noCount]), /unsupported population group/);
});

test("A market notice does not assign the whole population to a country", () => {
  const shop = record("5198"),
    fullerton = record("2023");
  assert.equal(shop.discovered, "2020-09-17");
  assert.equal(shop.notified, "2020-09-25");
  assert.equal(shop.disclosed, "2020-09-26");
  assert.equal(shop.geography.population_scope, "Unknown");
  assert.equal(fullerton.geography.population_scope, "Singapore service");
  assert.equal(
    fullerton.figures.reduce((t, x) => t + x.value, 0),
    156900,
  );
  assert.equal(
    fullerton.figures.every((x) => x.scope === "Singapore service"),
    true,
  );
  assert.equal(record("5144").profile.exposure, "Loss of access");
  assert.equal(record("0010").profile.exposure, "Copied or taken");
  assert.equal(record("3237").profile.scale.people, 214);
  assert.equal(record("3237").figures[0].unit, "letters");
});

import test from "node:test";
import assert from "node:assert/strict";
import { explorerPopulation, listed, selectionCSV, sortData } from "../src/explorer.js";
import { records } from "../scripts/load.mjs";

test("One listed date per incident, disclosure before a later decision", () => {
  for (const r of records) {
    assert.match(listed(r), /^\d{4}-\d\d-\d\d$/);
    assert.equal(
      listed(r),
      r.disclosed ? r.disclosed.slice(0, 10) : r.regulatory.published,
    );
  }
  assert.equal(
    new Set(sortData(records, "listed", true).map((r) => r.id)).size,
    records.length,
  );
});
test("People sort numerically with missing values last in both directions", () => {
  for (const desc of [true, false]) {
    const sorted = sortData(records, "people", desc).map(
      (r) => explorerPopulation(r).people,
    );
    const known = sorted.filter((v) => v != null);
    assert.deepEqual(
      sorted.slice(0, known.length),
      known.sort((a, b) => (desc ? b - a : a - b)),
    );
    assert(sorted.slice(known.length).every((n) => n == null));
  }
});
test("Filtered export keeps IDs, measurement scope, qualifiers and date basis", () => {
  const [sessions, passengers] = ["SG-0001", "SG-0004"].map((id) =>
    records.find((r) => r.id === id),
  );
  const out = selectionCSV(
    [sessions, passengers],
    ["organisation", "listed", "people"],
  );
  const [header, first, second] = out.trimEnd().split("\r\n");
  assert.equal(
    header,
    '"id","organisation","listed","people","basis","qualifier","scope","analysis_people","analysis_qualifier","analysis_basis"',
  );
  assert(first.includes('"","Disclosure"'));
  assert(second.includes('"1700000","Disclosure","about"'));
  assert.equal(
    selectionCSV(
      [{ id: "sample", organisation: '=1,"a"' }],
      ["organisation", "id", "__proto__"],
    ),
    `"id","organisation"\r\n"sample","'=1,""a"""\r\n`,
  );
});

test("Explorer shows confirmed lower bounds without reclassifying the Impact chart", () => {
  for (const r of records) {
    const v = explorerPopulation(r);
    if (r.profile.scale.basis === "Lower bound only") {
      assert.equal(v.people,r.impact.value);
      assert.equal(v.scope,r.impact.scope);
      assert.equal(v.qualifier,r.impact.qualifier);
      assert.equal(r.profile.scale.people,null);
    } else assert.equal(v.people,r.profile.scale.people);
  }
  const yoga=records.find(r=>r.id==="SG-3372");
  assert.deepEqual(explorerPopulation(yoga), {people:58,qualifier:"at least",scope:"Unknown"});
  assert.match(selectionCSV([yoga],["people"]), /"58","at least","Unknown","","","Lower bound only"/);
});

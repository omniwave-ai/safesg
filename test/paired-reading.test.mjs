import test from "node:test";
import assert from "node:assert/strict";
import { records } from "../scripts/load.mjs";
import { pairedReading } from "../src/paired-reading.js";
import { impact } from "../src/model.js";
import { timelineRow } from "../src/catalogue.js";

test("Evidence comparisons require both accounts, including on the timeline", () => {
  const rows = records.map(timelineRow);
  const selected = records.filter(r => pairedReading(r, records));
  assert.equal(selected.length, 4);
  for (const r of selected) {
    assert.equal(pairedReading(r, rows), pairedReading(r, records));
    assert.equal(pairedReading(r, [r]), "");
    assert.equal(pairedReading({...r,summary:"Revised"}, rows), "");
    const id = pairedReading(r, rows).match(/href="#(SG-\d+)"/)[1];
    assert.equal(pairedReading(r, rows.map(x=>x.id===id?{...x,summary:"Revised"}:x)), "");
  }
  assert.equal(impact(records.find(r=>r.id==="SG-3097")), "1 person");
});

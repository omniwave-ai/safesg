import { test } from "node:test";
import assert from "node:assert/strict";
import { records } from "../scripts/load.mjs";
import { timelineRow } from "../src/catalogue.js";
import { incidentTitle, incidentSchemaName } from "../src/pages.js";
import { comparisons, comparisonSection } from "../src/case-comparison.js";
import { relatedNotices } from "../src/suppliers.js";

const get = (id) => records.find((x) => x.id === "SG-" + id);
test("Incident headlines identify the event and preserve status in metadata", () => {
  assert.match(incidentTitle(get("0003")), /Koufu Eat.*backup/);
  assert.match(incidentTitle(get("3353")), /Manulife Singapore.*104/);
  assert.match(incidentTitle(get("2027")), /portal/);
  assert.match(incidentTitle(get("2033")), /wiped/);
  for (const r of records) {
    assert.ok(incidentTitle(r).endsWith(r.id));
    assert.ok(
      incidentSchemaName(r).includes(
        !r.disclosed
          ? "PDPC"
          : r.status === "Reported"
            ? "Possible data exposure reported"
            : "Data incident disclosed",
      ),
    );
  }
});

test("Related cases use the same sector or category and cover the full register", () => {
  const incoming = new Set();
  const compact = records.map(timelineRow).reverse();
  for (const r of records) {
    const peers = comparisons(r, records);
    assert.equal(new Set(peers.map((x) => x.id)).size, 2, r.id);
    for (const x of peers) {
      assert.notEqual(x.id, r.id);
      assert.ok(x.sector === r.sector || x.category === r.category);
    }
    const notices = relatedNotices(r, records);
    const html = comparisonSection(r, records, notices);
    assert.equal(comparisonSection(r, compact, notices), html);
    for (const [, id] of html.matchAll(/href="#(SG-\d+)"/g))
      assert.ok(!notices.includes('href="#' + id + '"'));
    for (const [, id] of (html + notices).matchAll(/href="#(SG-\d+)"/g))
      incoming.add(id);
  }
  assert.deepEqual(incoming, new Set(records.map((x) => x.id)));
  assert.ok(comparisons(get("3353"), records).includes(get("5157")));
  assert.ok(comparisons(get("0003"), records).includes(get("2024")));
});

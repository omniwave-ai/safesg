import test from "node:test";
import assert from "node:assert/strict";
import { unpack } from "../scripts/editions.mjs";
import { timelineRow } from "../src/catalogue.js";
import { story } from "../src/heading.js";
import { marketFigures } from "../src/reading.js";
import { detail } from "../src/detail.js";
import { searchRecords } from "../src/model.js";
import { matchNames } from "../src/organisation.js";

const { files } = unpack("data/editions/2026-12-16.9.json.gz");
const { records, release } = JSON.parse(files["incidents.json"]);
const get = (id) => records.find((r) => r.id === id);

test("Compact and full timelines agree on regional totals, bounds and the local unit", () => {
  for (const r of records) {
    const row = timelineRow(r);
    const amounts = (x) => marketFigures(x).map((f) => f.text);
    assert.deepEqual(amounts(row), amounts(r), r.id);
    for (const f of marketFigures(r)) {
      assert.ok(r.sources.some((s) => s.url === f.source));
      for (const sort of ["newest", "largest"]) {
        assert.ok(story(row, { sort, library: {} }).includes(f.text));
      }
    }
  }
  assert.deepEqual(
    marketFigures(get("SG-3225")).map((f) => f.text),
    ["5,561 customers across markets", "4,474 people in Singapore"],
  );
  assert.deepEqual(
    marketFigures(get("SG-4179")).map((f) => f.text),
    [
      "at least 2,600,000 people across markets",
      "about 1,950,000 accounts in Singapore",
    ],
  );
  assert.deepEqual(marketFigures(get("SG-2029")), []);
  const global = detail(get("SG-5132"), release.version);
  assert.match(
    global,
    /557,144 users worldwide[\s\S]*Singapore figure unknown/,
  );
  assert.doesNotMatch(
    detail(get("SG-3225"), release.version),
    /Singapore figure unknown/,
  );
});
test("The service shown on the mark finds the right legal entity before and after loading details", () => {
  for (const set of [records, records.map(timelineRow)]) {
    const rows = set.filter(searchRecords("Lingo Ace"));
    assert.deepEqual(
      rows.map((r) => r.id),
      ["SG-5132"],
    );
    assert.equal(matchNames(rows, "LingoAce").row.id, "SG-5132");
  }
});

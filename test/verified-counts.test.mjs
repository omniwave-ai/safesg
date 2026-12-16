import test from "node:test";
import assert from "node:assert/strict";
import { unpack } from "../scripts/editions.mjs";
import { claims } from "../src/claims.js";
import { footprint } from "../src/geography.js";
import { derive } from "../src/impact.js";
import { profileDetail } from "../src/impact-view.js";

function edition(number) {
  const { files } = unpack("data/editions/2026-12-16." + number + ".json.gz");
  return new Map(
    JSON.parse(files["incidents.json"]).records.map((r) => [r.id, r]),
  );
}

test("Evidence dates keep detection, notices and public reporting separate", () => {
  const before = edition(7),
    after = edition(8);
  const changed = [];
  for (const [id, r] of after) {
    const dates = (item) =>
      new Map(
        claims(item)
          .filter(({ key }) =>
            [
              "occurred",
              "discovered",
              "notified",
              "notified_pdpc",
              "disclosed",
            ].includes(key),
          )
          .map(({ key, value }) => [key, value]),
      );
    const old = dates(before.get(id));
    for (const [key, value] of dates(r)) {
      if (old.get(key) !== value) changed.push([key, id, value]);
      old.delete(key);
    }
    assert.equal(old.size, 0);
  }
  assert.equal(changed.length, 25);
  assert.deepEqual(changed.filter(([key]) => key === "disclosed").sort(), [
    ["disclosed", "SG-3375", "2021-10-21"],
    ["disclosed", "SG-4339", "2021-01-20"],
    ["disclosed", "SG-5156", "2019-03-11"],
  ]);
  assert.equal(after.get("SG-4339").discovered, null);
  assert.equal(after.get("SG-3339").disclosed, null);
  assert.equal(after.get("SG-3106").notified, "2014-10-02");
  assert.equal(after.get("SG-3093").notified, null);
});

test("The eight corrected populations retain bounds, overlaps and distinct units", () => {
  const after = edition(8);
  const get = (id) => after.get("SG-" + id);
  const counts = (id) => get(id).figures.map((f) => f.value);
  for (const [id, n] of [
    ["5163", null],
    ["5227", null],
    ["3089", null],
    ["3136", null],
    ["3096", 2],
    ["3127", 2472],
    ["3126", 8022],
    ["3232", 134],
  ]) {
    const r = get(id);
    assert.equal(derive(r, r.profile.facts).scale.people, n);
    assert.notEqual(footprint(r).population_scope, "Singapore-specific");
  }
  assert.equal(
    get("5163").impact.value - counts("5163").reduce((a, b) => a + b),
    9000,
  );
  assert.match(get("5163").summary, /9,000/);
  assert.deepEqual(counts("5227"), [206240, 44688]);
  assert.match(
    profileDetail(get("5227"), () => ""),
    /over 250,000 people/,
  );
  assert.equal(get("3089").impact.unit, "customers at risk");
  assert.deepEqual(counts("3136"), [11384, 10074, 1200]);
  assert.deepEqual(counts("3096"), [4000]);
  assert.equal(get("3096").figures[0].unit, "people at risk");
  assert.deepEqual(counts("3127"), [2223, 3764]);
  assert.deepEqual(counts("3126"), [7794]);
  assert.deepEqual(counts("3232"), [129, 5]);
});

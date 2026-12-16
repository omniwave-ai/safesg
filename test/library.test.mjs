import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { records, merges, requests, release } from "../scripts/load.mjs";
import { buildApi } from "../scripts/api.mjs";
import {
  buildEditions,
  freeze,
  unpack,
  inspectEdition,
} from "../scripts/editions.mjs";
import {
  worklists,
  organisations,
  workCSV,
  listingDate,
} from "../src/public-data.js";

function temporary(t) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "safesg-test-"));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  return d;
}
test("Organisation histories partition the register by exact name and date", () => {
  const groups = organisations(records);
  assert.deepEqual(
    [...groups.values()]
      .flat()
      .map((r) => r.id)
      .sort(),
    records.map((r) => r.id).sort(),
  );
  for (const [org, rows] of groups) {
    assert(rows.every((r) => r.organisation === org));
    const dates = rows.map(listingDate);
    assert.deepEqual(dates, [...dates].sort().reverse());
  }
  if (release.version === "2026-12-14.15") {
    assert.equal(groups.size, 372);
    assert.equal([...groups.values()].filter((a) => a.length > 1).length, 24);
    assert.deepEqual(
      groups.get("Love, Bonito").map((r) => r.id),
      ["SG-0026", "SG-3225"],
    );
  }
});
test("Contributor questions and exports use only eligible records", () => {
  const lists = worklists(records, requests);
  assert.deepEqual(lists.notice.map((r) => r.id).sort(), [...requests].sort());
  assert(
    lists.geography.every(
      (r) =>
        r.profile.scale.people && r.geography.population_scope === "Unknown",
    ),
  );
  assert(lists.population.every((r) => r.profile.scale.people == null));
  assert(lists.corroborate.every((r) => r.sources.length === 1));
  assert(lists.disclosure.every((r) => !r.disclosed && r.regulatory.published));
  for (const [key, rows] of Object.entries(lists)) {
    assert.equal(new Set(rows.map((r) => r.id)).size, rows.length);
    assert.equal(
      workCSV(rows, key, release.version).trimEnd().split("\r\n").length,
      rows.length + 1,
    );
  }
  if (release.version === "2026-12-14.15")
    assert.deepEqual(
      Object.values(lists).map((a) => a.length),
      [16, 129, 164, 259, 286],
    );
});
test("Frozen exports reject unexpected paths, byte changes and version collisions", (t) => {
  const dir = temporary(t);
  const { files } = unpack("data/editions/2026-12-14.12.json.gz");
  assert(freeze(files, dir));
  assert(!freeze(files, dir));
  assert.throws(() =>
    inspectEdition({ ...files, ".local/private.json": "{}" }),
  );
  assert.throws(
    () => inspectEdition({ ...files, "incidents.csv": "changed" }),
    /checksum mismatch/,
  );
  assert.throws(
    () =>
      freeze({ ...files, "manifest.json": files["manifest.json"] + " " }, dir),
    /frozen/,
  );
  const { editions: all, modified } = buildEditions(files, dir);
  assert(!modified.has("SG-0047"));
  assert.equal(
    all.find((e) => e.version === "2026-12-14.11").changes.removed,
    1,
  );
  assert.equal(
    all.find((e) => e.version === "2026-12-14.12").changes.revised,
    5,
  );
  for (const e of all)
    assert.equal(
      JSON.parse(fs.readFileSync(path.join(dir, e.path, "incidents.json")))
        .records.length,
      e.records,
    );
});
test("API reads back each published record, retires obsolete files and resolves merges", (t) => {
  const dir = temporary(t);
  const root = path.join(dir, "api/v1");
  fs.mkdirSync(path.join(root, "incidents"), { recursive: true });
  fs.writeFileSync(path.join(root, "incidents/SG-99999999.json"), "stale");
  buildApi({ records, merges, requests, release }, dir);
  const read = (f) => JSON.parse(fs.readFileSync(path.join(root, f)));
  assert.equal(read("index.json").incidents, records.length);
  assert.equal(
    fs.readdirSync(path.join(root, "incidents")).length,
    records.length + merges.length,
  );
  const byId = new Map(records.map((r) => [r.id, r]));
  for (const item of read("incidents.json").records)
    assert.deepEqual(read(item.record).record, byId.get(item.id));
  for (const m of merges)
    assert.deepEqual(read("incidents/" + m.id + ".json").merged, m);
  assert.equal(
    read("organisations.json").organisations.flatMap((r) => r.incidents).length,
    records.length,
  );
  assert.equal(read("worklists.json").tasks.length, 5);
});

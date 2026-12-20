import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import { basename, join, resolve } from "node:path";
import test from "node:test";
import { checkCorrections, checkVerifiedRelease } from "../scripts/compare.mjs";
import {
  checkHarmChange,
  validateHarmRelease,
} from "../scripts/harm-release.mjs";
import { fingerprint } from "../scripts/harm-scores.mjs";
import { installHarm } from "../src/harm-label.js";

test.afterEach(() => installHarm({}));
const priorEdition = "2026-12-19.9",
  edition = "2026-12-19.10";
const original = {
  id: "SG-9900",
  uuid: "a",
  organisation: "Example",
  summary: "Original",
  sources: [{ url: "https://example.org/notice" }],
};
const corrected = {
  ...original,
  summary: "Corrected",
  revisions: [{ field: "summary", edition, source: original.sources[0].url }],
};
const other = { ...original, id: "SG-9901", uuid: "b" };
const score = { group: "Staff", score: 60, sources: [0] };
const gap = { group: "Visitors", score: null, gap: "scope", sources: [0] };
function data(rows, version = edition) {
  return {
    method: "0.2",
    basis_edition: version,
    records: Object.fromEntries(
      rows.map((r) => [
        r.id,
        {
          revision: fingerprint(r),
          groups: structuredClone([score, gap]),
        },
      ]),
    ),
  };
}

test("Every current incident needs a matching assessment, including documented gaps", () => {
  const current = [corrected, other];
  const validate = (dataset) => validateHarmRelease(current, edition, dataset);
  const valid = data(current);
  valid.records[other.id].groups = [gap];
  validate(valid);
  assert.throws(() => validate(data([original, other])), /Reassess.*SG-9900/);
  assert.throws(() => validate(data([corrected])), /SG-9901 missing/);
  assert.throws(
    () => validate(data([...current, { ...original, id: "SG-9902" }])),
    /Unexpected harm/,
  );
  assert.throws(() => validate(data(current, priorEdition)), /basis_edition/);
  assert.throws(() => validate({ ...valid, method: "0.1" }));
  for (const invalid of [
    { ...score, score: 0 },
    { ...score, sources: [1] },
    { ...score, sources: [0, 0] },
    { ...score, score: null },
    { ...gap, gap: "unknown" },
    { ...gap, gap: ["scope"] },
  ]) {
    valid.records[other.id].groups = [invalid];
    assert.throws(() => validate(valid), /SG-9901/);
  }
});

test("The whole assessment file must contain only public fields", () => {
  const rows = [corrected, other];
  const dataset = data(rows);
  const untouched = dataset.records[other.id];
  for (const target of [dataset, untouched, ...untouched.groups]) {
    target.private_notes = "private";
    assert.throws(
      () => validateHarmRelease(rows, edition, dataset),
      /public assessment fields/,
    );
    delete target.private_notes;
  }
});

test("Scoped releases limit rating changes to new or corrected incidents", () => {
  const previous = [original, other];
  const records = [corrected, { ...other, revisions: [] }];
  const changes = {
    previous,
    records,
    priorEdition,
    edition,
    priorData: data(previous, priorEdition),
    dataset: data(records),
    strict: true,
  };
  changes.dataset.records[original.id].groups[0].score = 81;
  checkHarmChange(changes);
  checkHarmChange({
    ...changes,
    previous: [original],
    priorData: data([original], priorEdition),
  });
  changes.dataset.records[other.id].groups[0].score = 81;
  assert.throws(() => checkHarmChange(changes), /SG-9901 unrelated/);
  const files = [
    "data/release.json",
    "data/harm-scores.json",
    "data/incidents/SG-9900.json",
  ];
  for (const check of [checkCorrections, checkVerifiedRelease]) {
    check(previous, records, edition, files);
    assert.throws(
      () =>
        check(previous, records, edition, [
          ...files,
          "data/assessment-editions/" + priorEdition + ".json.gz",
        ]),
      /Unexpected release file/,
    );
    assert.throws(
      () => check(previous, previous, edition, files),
      /No material changes/,
    );
  }
});

test("A general reassessment of unchanged evidence still needs a new edition", () => {
  const rows = [original];
  const changes = {
    previous: rows,
    records: rows,
    priorEdition,
    edition,
    strict: false,
    priorData: data(rows, priorEdition),
    dataset: data(rows),
  };
  changes.dataset.records[original.id].groups[0].score = 81;
  checkHarmChange(changes);
  changes.dataset.basis_edition = priorEdition;
  assert.throws(
    () => checkHarmChange({ ...changes, edition: priorEdition }),
    /new edition/,
  );
});

test("Freeze rejects stale builds and pending scores before either archive is written", (t) => {
  const cwd = fs.mkdtempSync(join(os.tmpdir(), "safesg-freeze-"));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const archives = ["editions", "assessment-editions"];
  fs.cpSync("data", join(cwd, "data"), {
    recursive: true,
    filter: (src) => !archives.includes(basename(src)),
  });
  fs.mkdirSync(join(cwd, "dist"));
  const write = (file, obj) =>
    fs.writeFileSync(join(cwd, file), JSON.stringify(obj));
  write("dist/manifest.json", { sha256: { "incidents.json": "old" } });
  write("dist/incidents.json", { records: [] });
  function rejects(reason) {
    const run = spawnSync(process.execPath, [resolve("scripts/freeze.mjs")], {
      cwd,
      encoding: "utf8",
    });
    assert.equal(run.status, 1);
    assert.match(run.stderr, reason);
    for (const dir of archives) assert(!fs.existsSync(join(cwd, "data", dir)));
  }
  rejects(/Rebuild dist\/incidents.json/);
  const file = "data/harm-scores.json";
  const stale = JSON.parse(fs.readFileSync(file, "utf8"));
  Object.values(stale.records)[0].revision = "old";
  write(file, stale);
  rejects(/Reassess changed incidents/);
});

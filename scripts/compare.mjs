import { isDeepStrictEqual } from "node:util";
import assert from "node:assert/strict";
const core = [
  "organisation",
  "related",
  "sector",
  "title",
  "summary",
  "category",
  "status",
  "occurred",
  "discovered",
  "notified",
  "disclosed",
  "impact",
  "geography",
  "information",
  "regulatory",
  "figures",
  "assessment",
  "profile",
  "updates",
  "citations",
  "sources",
];
// This guard limits the release scope. It cannot establish the truth of a claim.
export function checkCorrections(previous, current, edition, files) {
  const before = new Map(previous.map((row) => [row.id, row]));
  assert.equal(current.length, before.size, "Incident count changed");
  const allowed = new Set([
    "data/release.json",
    "data/editions/" + edition + ".json.gz",
    "test/verified-counts.test.mjs",
  ]);
  for (const row of current) {
    const old = before.get(row.id);
    assert(
      old && row.uuid === old.uuid,
      row.id + " is not an existing incident",
    );
    assert.equal(
      row.organisation,
      old.organisation,
      row.id + " organisation changed",
    );
    assert(
      old.sources.every((s) => row.sources.some((t) => t.url === s.url)),
      row.id + " previous source removed",
    );
    before.delete(row.id);
    allowed.add("data/incidents/" + row.id + ".json");
  }
  for (const file of files)
    assert(allowed.has(file), "Unexpected release file " + file);
  assert(
    files.includes("data/release.json"),
    "Use a new edition for corrections",
  );
  assert(
    compare(previous, current, edition).changed > 0,
    "No material changes",
  );
}

export function compare(previous, current, edition) {
  const live = new Map(current.map((row) => [row.id, row]));
  const report = { added: 0, changed: 0, unchanged: 0 };
  for (const old of previous) {
    const row = live.get(old.id);
    assert(
      row,
      old.id + " missing. Review withdrawals separately before removing an ID.",
    );
    assert.equal(row.uuid, old.uuid, old.id + " UUID changed");
    const history = old.revisions || [];
    const log = row.revisions || [];
    assert.deepEqual(
      log.slice(0, history.length),
      history,
      old.id + " existing history changed",
    );
    const notes = log.slice(history.length);
    const fields = core.filter((k) => !isDeepStrictEqual(old[k], row[k]));
    for (const k of fields) {
      // A citation or supporting link may accompany the same field correction.
      if (
        ["citations", "sources"].includes(k) &&
        fields.some((f) => !["citations", "sources"].includes(f))
      )
        continue;
      assert(
        notes.some((note) => note.field === k && note.edition === edition),
        old.id + " add a sourced revision for " + k,
      );
    }
    for (const note of notes)
      assert(
        fields.includes(note.field) && note.edition === edition,
        old.id + " unmatched revision",
      );
    if (fields.length) report.changed++;
    else report.unchanged++;
    live.delete(row.id);
  }
  report.added = live.size;
  return report;
}

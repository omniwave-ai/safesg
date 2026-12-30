import { esc } from "../src/model.js";
import test from "node:test";
import assert from "node:assert/strict";
import { records, release } from "../scripts/load.mjs";
import entries from "../src/newsroom.json" with { type: "json" };
import {
  readerPacket,
  validateReader,
  needsReaderReview,
} from "../scripts/reader-review.mjs";
import { prepareHarm } from "../scripts/harm-scores.mjs";
import { detail } from "../src/detail.js";
import { loadNotes } from "../scripts/incident-context.mjs";
import scores from "../data/harm-scores.json" with { type: "json" };
prepareHarm(records);
const notes = loadNotes();
const find = (id) => records.find((r) => r.id === id);
test("Edited summaries preserve sources and separate unrated groups from assessed groups", () => {
  for (const r of records) {
    assert(entries[r.id]?.reader, r.id);
    const p = readerPacket(r),
      e = entries[r.id];
    validateReader(r, e, p);
    const html = detail(r, release.version, [], [], notes[r.id]);
    const card = html.split('class="reader-harm"')[1].split("</section>")[0];
    assert.equal(card.match(/class="reader-group"/g).length, p.groups.length);
    assert.equal(
      (card.match(/class="unrated"/g) || []).length,
      p.groups.filter((g) => !g.band).length,
    );
    assert(!card.includes("/100"));
    assert(html.includes("Full research notes"));
    assert(html.includes(esc(notes[r.id].facts[0].text.slice(0, 16))), r.id);
  }
});
test("A changed harm assessment or underlying account invalidates reviewed copy", () => {
  const r = find("SG-0057"),
    e = entries[r.id];
  const altered = structuredClone(scores);
  altered.records[r.id].groups[0].score--;
  assert.throws(() => validateReader(r, e, readerPacket(r, altered)), /review/);
  const note = structuredClone(notes[r.id]);
  note.facts[0].text += " Updated.";
  assert.throws(
    () => validateReader(r, e, readerPacket(r, scores, { [r.id]: note })),
    /review/,
  );
});
test("Unsupported ratings, missing groups, stale copy and invalid source numbers are blocked", () => {
  const r = find("SG-0009");
  for (const mutate of [
    (a) => (a.leadRefs = [0]),
    (a) => (a.sections[0].refs = [99]),
    (a) => (a.groups = {}),
    (a) => (Object.values(a.groups)[0].why = "Assumed"),
    (a) => (a.evidence = "old"),
  ]) {
    const e = structuredClone(entries[r.id]);
    mutate(e.reader);
    assert(needsReaderReview(r, e));
  }
});
test("Missing reader copy and duplicate group labels return to the queue", () => {
  const r = find("SG-0009");
  assert(needsReaderReview(r, {}));
  const e = structuredClone(entries[r.id]);
  const [first, second] = Object.values(e.reader.groups);
  second.label = first.label;
  assert(needsReaderReview(r, e));
});
test("A limit is visible only alongside the assessed group it qualifies", () => {
  const r = find("SG-5278"), e = structuredClone(entries[r.id]);
  const [rated,gap] = Object.values(e.reader.groups);
  assert(rated.limit && gap.missing);
  const html = detail(r, release.version, [], [], notes[r.id]);
  assert(html.includes(esc(rated.limit)));
  assert.equal((html.match(/class="rating-limit"/g)||[]).length,1);
  gap.limit = rated.limit;
  assert(needsReaderReview(r,e));
  delete gap.limit;
  rated.limit = "Assumed score 99/100";
  assert(needsReaderReview(r,e));
});

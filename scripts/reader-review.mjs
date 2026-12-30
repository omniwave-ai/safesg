import assert from "node:assert/strict";
import scores from "../data/harm-scores.json" with { type: "json" };
import notes from "../data/incident-context.json" with { type: "json" };
import { fingerprint } from "./harm-scores.mjs";
import { scoreBand } from "../src/harm-label.js";

export function readerPacket(r, dataset = scores, context = notes) {
  const assessment = dataset.records[r.id];
  const note = context[r.id];
  const current =
    assessment?.revision === fingerprint(r) &&
    note?.revision === fingerprint(r);
  return {
    evidence: current ? fingerprint([dataset.method, assessment, note]) : null,
    groups: current
      ? assessment.groups.map((g) => ({
          group: g.group,
          band: scoreBand(g.score),
          gap: g.gap,
          references: g.sources.map((i) => i + 1),
        }))
      : [],
    facts: current ? note.facts : [],
    sources: r.sources.map((s, i) => ({ ref: i + 1, url: s.url })),
  };
}

export function validateReader(r, e, packet = readerPacket(r)) {
  const a = e.reader;
  const fail =
    r.id + " needs editorial review of its reader copy and harm evidence";
  assert(packet.evidence && a.evidence === packet.evidence, fail);
  const line = (s, max) =>
    typeof s === "string" &&
    s.trim() &&
    s.length <= max &&
    !/[<>\n]|\d+\s*\/\s*100/.test(s);
  for (const field of ["lead", "deck", "advice"])
    assert(line(e[field], 450), fail);
  assert(!e.why && e.lead !== e.deck, fail);
  const refs = (xs) =>
    Array.isArray(xs) &&
    xs.length > 0 &&
    xs.every((i) => Number.isInteger(i) && i > 0 && i <= r.sources.length);
  assert(
    refs(a.leadRefs) && Array.isArray(a.sections) && a.sections.length >= 2,
    fail,
  );
  for (const s of a.sections)
    assert(line(s.heading, 90) && line(s.text, 600) && refs(s.refs), fail);
  assert.deepEqual(
    Object.keys(a.groups).sort(),
    packet.groups.map((g) => g.group).sort(),
    fail,
  );
  const labels = Object.values(a.groups).map(row => row.label);
  assert.equal(new Set(labels).size, labels.length, fail);
  for (const g of packet.groups) {
    const row = a.groups[g.group];
    const key = g.band ? "why" : "missing";
    const limit = g.band && Object.hasOwn(row, "limit");
    const finding = !g.band && Object.hasOwn(row, "finding");
    if (finding) assert(["Investigation ongoing", "No evidence of reading", "No evidence of copying", "Returned unopened", "No evidence of access"].includes(row.finding), fail);
    if (limit) assert(line(row.limit, 280), fail);
    assert.deepEqual(Object.keys(row).sort(), ["label", key, ...(finding ? ["finding"] : []), ...(limit ? ["limit"] : [])].sort(), fail);
    assert(line(row.label, 90) && line(row[key], 350), fail);
  }
}

export function needsReaderReview(r, e) {
  if (!e?.reader) return true;
  try {
    validateReader(r, e);
    return false;
  } catch {
    return true;
  }
}

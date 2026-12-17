import assert from "node:assert/strict";

const stages = [
  "Airline coordination",
  "In-app check",
  "Public statement",
  "Contact planned",
  "Contact confirmed",
  "Direct notice",
  "Contact in stages",
];
const keys = ["action", "help", "reviewed", "sources", "stage", "what", "who"];
export function validateNotices(records, reviews, release) {
  const rows = new Map(records.map((r) => [r.id, r]));
  for (const [id, n] of Object.entries(reviews)) {
    const r = rows.get(id);
    assert(r, "Unknown notice incident " + id);
    assert.deepEqual(
      Object.keys(n).sort(),
      keys,
      id + " unexpected notice fields",
    );
    assert(stages.includes(n.stage), id + " unreviewed notification stage");
    assert(
      /^\d{4}-\d\d-\d\d$/.test(n.reviewed) &&
        Number.isFinite(Date.parse(n.reviewed)) &&
        new Date(n.reviewed).toISOString().slice(0, 10) === n.reviewed &&
        n.reviewed <= release.compiled,
      id + " invalid notice review date",
    );
    assert(
      Array.isArray(n.sources) &&
        n.sources.length &&
        new Set(n.sources).size === n.sources.length,
      id + " list each notice source once",
    );
    for (const url of n.sources)
      assert(
        r.sources.some(
          (s) =>
            s.url === url &&
            s.published !== null &&
            s.published <= n.reviewed &&
            s.role !== "Listing metadata",
        ),
        id + " missing or invalid notice source",
      );
    for (const field of ["who", "what", "action", "help"]) {
      const value = n[field];
      assert(
        value === null ||
          (typeof value === "string" &&
            value.trim().length >= 8 &&
            value.length <= 500 &&
            !/[<>]|https?:|\S+@\S+|[\r\n]/i.test(value)),
        id + " invalid notice field " + field,
      );
    }
    assert(
      !!r.notified === ["Direct notice", "Contact in stages"].includes(n.stage),
      id +
        " direct notice needs individual date evidence, use Contact confirmed when undated",
    );
  }
}

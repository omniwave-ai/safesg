// Public evidence only. An edition's compile date is an upper bound on first use.
// A crawler sighting, a publisher's date and an editorial check are different events.
import assert from "node:assert/strict";
import { tableCSV } from "../src/model.js";

const key = (id, url) => JSON.stringify([id, url]);
const fields = (s) => [s.publisher, s.published, s.date_basis, s.role, s.scope];
export function sourceLedger() {
  const seen = new Map();
  const events = [];
  let last;
  function record(entry, kind, e) {
    const { id, source: s } = entry;
    events.push([
      id,
      s.url,
      s.publisher,
      s.date_basis ? "" : s.published,
      s.date_basis ? s.published : "",
      s.role,
      s.scope,
      kind,
      e.version,
      e.compiled,
    ]);
  }
  function observe(e, records) {
    const current = new Set();
    for (const r of records)
      for (const s of r.sources || []) {
        const k = key(r.id, s.url);
        assert(!current.has(k), "Duplicate citation " + r.id);
        current.add(k);
        const prev = seen.get(k);
        const entry = {
          id: r.id,
          source: s,
          first: prev?.first || e,
          active: true,
        };
        if (!prev) record(entry, last ? "added" : "baseline", e);
        else if (!prev.active) record(entry, "restored", e);
        else if (
          JSON.stringify(fields(prev.source)) !== JSON.stringify(fields(s))
        )
          record(entry, "metadata", e);
        seen.set(k, entry);
      }
    for (const [k, entry] of seen)
      if (entry.active && !current.has(k)) {
        entry.active = false;
        record(entry, "removed", e);
      }
    last = e;
  }
  function publish(records, checks) {
    const dates = new Map();
    for (const { id, url, checked } of checks) {
      const k = key(id, url);
      // A pre-freeze build may already contain a newly checked source.
      // Its date only goes public once that edition has been saved.
      assert(
        seen.has(k) ||
          records.some(
            (r) => r.id === id && r.sources.some((s) => s.url === url),
          ),
        "Check must reference a current or archived citation " + id,
      );
      assert(
        /^\d{4}-\d\d-\d\d$/.test(checked) &&
          new Date(checked).toISOString().startsWith(checked) &&
          checked <= new Date(Date.now() + 28800000).toISOString().slice(0, 10),
        "Invalid check date",
      );
      const days = dates.get(k) || [];
      assert(!days.includes(checked), "Duplicate check");
      dates.set(k, [...days, checked].sort());
    }
    // Align with the exact source order in the current payload. Unfrozen additions
    // cannot be assigned a date from a different URL or another incident.
    const citations = Object.fromEntries(
      records.map((r) => [
        r.id,
        r.sources.map((s) => {
          const k = key(r.id, s.url);
          const item = seen.get(k);
          if (!item?.active) return null;
          return [
            item.first.version,
            item.first.compiled,
            dates.get(k)?.at(-1),
          ];
        }),
      ]),
    );
    const csv = tableCSV([
      [
        "id",
        "url",
        "publisher",
        "published",
        "updated",
        "role",
        "scope",
        "event",
        "edition",
        "compiled",
        "editorial_checks_sgt",
        "edition_record",
      ],
      ...events.map((row) => [
        ...row,
        (dates.get(key(row[0], row[1])) || []).join(" | "),
        row[7] === "removed"
          ? ""
          : "https://breaches.01-digital.com/releases/" +
            row[8] +
            "/incidents/" +
            row[0],
      ]),
    ]);
    return { citations, csv };
  }
  return { observe, publish };
}

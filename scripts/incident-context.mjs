import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fingerprint } from "./harm-scores.mjs";

import { contextLabels, contextCSV } from "../src/incident-context.js";

export const loadNotes = () =>
  JSON.parse(readFileSync("data/incident-context.json", "utf8"));
export function validateNotes(records, notes) {
  const ids = new Set(records.map((r) => r.id));
  for (const id of Object.keys(notes))
    assert(ids.has(id), id + " retired or unknown");
  for (const r of records) {
    const note = notes[r.id];
    const fail = r.id + " needs incident context review";
    assert(
      note && note.uuid === r.uuid && note.revision === fingerprint(r),
      fail,
    );
    assert.deepEqual(
      Object.keys(note).sort(),
      ["facts", "revision", "uuid"],
      fail,
    );
    assert(Array.isArray(note.facts) && note.facts.length, fail);
    const seen = new Set();
    for (const f of note.facts) {
      assert.deepEqual(
        Object.keys(f).sort(),
        ["kind", "locator", "text", "url"],
        fail,
      );
      assert(Object.hasOwn(contextLabels, f.kind), fail);
      assert(
        r.sources.some((s) => s.url === f.url && s.role !== "Listing metadata"),
        fail + " · unlisted or listing-only source",
      );
      for (const key of ["text", "locator"]) {
        const t = f[key];
        assert(
          typeof t === "string" &&
            t.trim() &&
            !/[<>\r\n]|\b[STFGM]\d{7}[A-Z]\b|\S+@\S+\.\S+/i.test(t),
          fail + " · invalid " + key,
        );
      }
      assert(
        !seen.has(f.text) && f.text !== r.summary,
        fail + " · repeated text",
      );
      seen.add(f.text);
    }
  }
}
export function publishNotes(records, release, notes, write) {
  const body = JSON.stringify({ edition: release.version, notes });
  write("incident-context.csv", contextCSV(records, release, notes));
  write("incident-context.json", body);
  return fingerprint({ edition: release.version, notes });
}

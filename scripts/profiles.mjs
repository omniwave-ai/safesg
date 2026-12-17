// Standard-library-only, also used from the scheduled Python collector.
import { validateNotices } from "./notices.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { footprint, measures, scopes } from "../src/geography.js";
import { derive, categories } from "../src/impact.js";
const data = fileURLToPath(new URL("../data/", import.meta.url));
export function checkProfile(r, cutoff) {
  const p = r.profile;
  assert(p?.facts, r.id + " impact profile required");
  const f = p.facts;
  const sources = new Set(
    r.sources
      .filter(
        (s) =>
          s.published && s.published <= cutoff && s.role !== "Listing metadata",
      )
      .map((s) => s.url),
  );
  for (const url of [
    p.source,
    p.scale.source,
    p.information_source,
    f.scope_note?.source,
    ...(f.consequences || []).map((v) => v.source),
    ...(f.suppliers || []).map((v) => v.source),
  ])
    if (url)
      assert(sources.has(url), r.id + " unlisted or ineligible impact source");
  const g = r.geography;
  assert(
    g && Array.isArray(g.comparisons) && g.basis?.trim().length >= 12,
    r.id + " missing geography evidence",
  );
  assert(sources.has(g.source), r.id + " unlisted geographic source");
  if (g.population_group !== undefined)
    assert(
      p.scale.people &&
        sources.has(p.scale.source) &&
        typeof g.population_group === "string" &&
        g.population_group.trim().length >= 6 &&
        g.population_group.length <= 150 &&
        !/[<>]/.test(g.population_group),
      r.id + " unsupported population group",
    );
  const expected = footprint(r);
  for (const k of Object.keys(expected))
    assert.equal(g[k], expected[k], r.id + " stale " + k);
  const used = new Set([g.source]);
  for (const c of g.comparisons) {
    assert(
      sources.has(c.source) &&
        !used.has(c.source) &&
        c.note?.trim().length >= 12 &&
        [
          "Same figure",
          "Different measure",
          "Different estimate",
          "Context",
        ].includes(c.relation),
      r.id + " invalid geographic comparison",
    );
    assert(
      c.relation !== "Same figure" || measures(r).length,
      r.id + " missing compared amount",
    );
    used.add(c.source);
  }
  for (const m of measures(r)) {
    assert(
      scopes.includes(m.scope) &&
        sources.has(m.source) &&
        Number.isSafeInteger(m.value) &&
        m.value > 0,
      r.id + " invalid scoped amount",
    );
  }
  if (f.distribution)
    assert(
      r.assessment.attributes.includes("Confidentiality"),
      r.id + " distribution without access evidence",
    );
  if (f.people)
    assert(
      p.exposure !== "Unknown" &&
        p.exposure !== "Possible exposure" &&
        r.status === "Confirmed" &&
        Number.isSafeInteger(f.people.value) &&
        f.people.value > 0,
      r.id + " unsupported subgroup count",
    );
  if (f.limited)
    assert(
      p.severity === "Low",
      r.id + " limited contact classification needs review",
    );
  assert(
    r.information.every((field) =>
      Object.values(categories).flat().includes(field),
    ),
    r.id + " unmapped information type",
  );
  assert.deepEqual(p, derive(r, f), r.id + " impact calculation is stale");
}
if (path.resolve(process.argv[1] || "") === fileURLToPath(import.meta.url)) {
  const refresh = process.argv[2] === "--refresh";
  const id = process.argv[3];
  if (refresh) assert(/^SG-\d{4,}$/.test(id), "Supply a single incident ID");
  const release = JSON.parse(fs.readFileSync(data + "release.json"));
  const cutoff = release.through;
  const records = [];
  const failed = [];
  let checked = 0;
  for (const name of fs.readdirSync(data + "incidents").sort()) {
    if (!name.endsWith(".json") || (refresh && name !== id + ".json")) continue;
    const file = data + "incidents/" + name;
    const r = JSON.parse(fs.readFileSync(file));
    checked++;
    records.push(r);
    try {
      if (refresh) {
        r.profile = derive(r, r.profile?.facts || {});
        Object.assign(r.geography, footprint(r));
      }
      checkProfile(r, cutoff);
      if (refresh) fs.writeFileSync(file, JSON.stringify(r, null, 2) + "\n");
    } catch (e) {
      failed.push(r.id);
      if (refresh) throw e;
    }
  }
  assert(checked > 0);
  if (!refresh)
    validateNotices(
      records,
      JSON.parse(fs.readFileSync(data + "notices.json")),
      release,
    );
  console.log(JSON.stringify({ checked, failed }));
  if (failed.length) process.exitCode = 1;
}

// Read-only companion to profiles.mjs for the scanner, which has no npm installs.
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { harmVersion } from "../src/harm-label.js";
import { validateAssessmentFields } from "./harm-release.mjs";
import { prepareHarm } from "./harm-scores.mjs";

const data = fileURLToPath(new URL("../data/", import.meta.url));
const read = (file) => JSON.parse(fs.readFileSync(data + file, "utf8"));
const { version: edition } = read("release.json");
const dataset = read("harm-scores.json");
assert(edition && dataset.method === harmVersion);
assert(dataset.records && dataset.records.constructor === Object);
const ids = new Set();
const pending = [],
  invalid = [];
let withScore = 0,
  withoutScore = 0,
  partial = 0,
  groups = 0,
  scoredGroups = 0;

for (const name of fs.readdirSync(data + "incidents").sort()) {
  if (!name.endsWith(".json")) continue;
  const record = read("incidents/" + name);
  const { id } = record;
  assert(/^SG-\d{4,}$/.test(id) && name === id + ".json");
  ids.add(id);
  // Isolate bad groups so a single invalid entry cannot hide other pending IDs.
  let rows;
  try {
    rows = prepareHarm([record], dataset).rows[id];
    if (rows) validateAssessmentFields(id, dataset.records[id]);
  } catch {
    invalid.push(id);
    continue;
  }
  if (!rows) {
    pending.push(id);
    continue;
  }
  // prepareHarm accepts a null score only with a recognised evidence gap.
  const scored = rows.filter(([, score]) => score !== null).length;
  groups += rows.length;
  scoredGroups += scored;
  if (scored) withScore++;
  else withoutScore++;
  if (scored && scored < rows.length) partial++;
}
assert(ids.size > 0);
const orphaned = Object.keys(dataset.records)
  .filter((id) => !ids.has(id))
  .sort();
const ok =
  edition === dataset.basis_edition &&
  !pending.length &&
  !invalid.length &&
  !orphaned.length;
console.log(
  JSON.stringify({
    ok,
    method: dataset.method,
    edition,
    basis_edition: dataset.basis_edition,
    checked: ids.size,
    reviewed: withScore + withoutScore,
    with_score: withScore,
    without_score: withoutScore,
    partial,
    groups,
    scored_groups: scoredGroups,
    pending,
    invalid,
    orphaned,
  }),
);
if (!ok) process.exitCode = 1;

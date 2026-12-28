import fs from "node:fs";
import { singaporeDay } from "../src/advisories.js";
import { loadNotes, validateNotes } from "./incident-context.mjs";
import { freeze, readExports, inspectEdition } from "./editions.mjs";
import { prepareSupplement } from "./assessment-editions.mjs";
import assert from "node:assert/strict";
import { records, release, merges } from "./load.mjs";
import { validateHarmRelease } from "./harm-release.mjs";
import { fingerprint } from "./harm-scores.mjs";

validateNotes(records, loadNotes());
validateHarmRelease(records, release.version);
const files = readExports("dist");
assert.equal(
  fingerprint(JSON.parse(files["incidents.json"])),
  fingerprint({ release, records, merges }),
  "Rebuild dist/incidents.json from the current register before freezing",
);
const saveSupplement = prepareSupplement(files);
const result = freeze(files);
if (result && singaporeDay() > release.compiled) {
  const ledger = "data/edition-days.json";
  const days = JSON.parse(fs.readFileSync(ledger, "utf8"));
  days[release.version] = singaporeDay();
  fs.writeFileSync(ledger, JSON.stringify(days, null, 2) + "\n");
}
const saved = saveSupplement();
console.log(
  inspectEdition(files).version,
  result || saved
    ? "edition and harm assessment saved. Rebuild to include both."
    : "already saved and verified.",
);

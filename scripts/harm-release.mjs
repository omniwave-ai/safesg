import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { prepareHarm } from "./harm-scores.mjs";

const readHarm = () =>
  JSON.parse(readFileSync("data/harm-scores.json", "utf8"));

function publicFields(value, names, context) {
  assert(
    value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      Object.keys(value).length === names.length &&
      names.every((key) => Object.hasOwn(value, key)),
    context + " requires only the public assessment fields " + names.join(", "),
  );
}

export function validateAssessmentFields(id, entry) {
  publicFields(entry, ["revision", "groups"], id);
  assert(Array.isArray(entry.groups), id + " needs an assessment");
  for (const g of entry.groups) {
    const fields = ["group", "score", "sources"];
    if (g?.score === null) fields.push("gap");
    publicFields(g, fields, id);
    assert(
      Array.isArray(g.sources) &&
        g.sources.length === new Set(g.sources).size &&
        (g.score !== null || typeof g.gap === "string"),
      id + " invalid assessment references or gap",
    );
  }
}

// Validate the entire source file, including keys the public exporter ignores.
// The preview may have pending records. A release must resolve every one.
export function validateHarmRelease(records, edition, dataset = readHarm()) {
  publicFields(dataset, ["method", "basis_edition", "records"], "Harm data");
  assert(dataset.basis_edition === edition, "Wrong harm basis_edition");
  const ids = new Set(records.map((r) => r.id));
  assert(
    ids.size === records.length &&
      dataset.records &&
      typeof dataset.records === "object" &&
      !Array.isArray(dataset.records) &&
      Object.keys(dataset.records).every((id) => ids.has(id)),
    "Unexpected harm incident IDs",
  );
  for (const { id } of records) {
    assert(Object.hasOwn(dataset.records, id), id + " missing harm assessment");
    const entry = dataset.records[id];
    validateAssessmentFields(id, entry);
  }
  const { pending } = prepareHarm(records, dataset);
  assert(!pending.length, "Reassess changed incidents " + pending.join(", "));
}

// A general review can include a separately approved reassessment. A scoped
// release may only change groups for an addition or a corrected incident.
export function checkHarmChange({
  previous,
  records,
  priorEdition,
  edition,
  priorData,
  strict,
  dataset = readHarm(),
}) {
  validateHarmRelease(records, edition, dataset);
  if (priorEdition === edition)
    assert(
      isDeepStrictEqual(priorData, dataset),
      "Use a new edition for changed harm assessments",
    );
  if (!strict) return;
  const before = new Map(previous.map((r) => [r.id, r]));
  for (const row of records) {
    const old = before.get(row.id);
    // Reordering keys or adding an empty revision log isn't new evidence.
    if (
      !old ||
      !isDeepStrictEqual(
        { ...old, revisions: null },
        { ...row, revisions: null },
      )
    )
      continue;
    assert(
      isDeepStrictEqual(
        priorData?.records[row.id]?.groups,
        dataset.records[row.id].groups,
      ),
      row.id + " unrelated harm assessment changed",
    );
  }
}

import test from "node:test";
import assert from "node:assert/strict";
import { verifyMarks } from "../scripts/verify-marks.mjs";
import { brand } from "../src/reading.js";
import icons from "../src/brands.json" with { type: "json" };
import { records } from "../scripts/load.mjs";
test("Every organisation has reviewed artwork or an explicit editorial decision", async () => {
  const { logos, initials } = await verifyMarks(records);
  assert.equal(
    logos + initials,
    new Set(records.map((r) => r.organisation)).size,
  );
  assert.match(
    brand(records.find((r) => r.id === "SG-0066")),
    /brand official/,
  );
});
test("A new incident cannot silently reuse an earlier logo exception", async () => {
  const r = { id: "SG-9999", organisation: "Example Co" };
  const reviews = {
    "Example Co": {
      reviewed: "2026-12-28",
      incidents: [r.id],
      reason: "No verified company icon was available.",
    },
  };
  await assert.rejects(verifyMarks([r], {}, {}), /needs logo review/);
  await verifyMarks([r], {}, reviews);
  assert.match(brand(r), /initials.*>EC</);
  await assert.rejects(
    verifyMarks([r, { ...r, id: "SG-9998" }], {}, reviews),
    /needs logo review/,
  );
});
test("Review rejects broken or remotely loaded artwork and conflicting entries", async () => {
  const r = { id: "SG-0066", organisation: "Wego" };
  for (const changes of [
    { source: "http://invalid.example" },
    { icon: "https://invalid.example/logo" },
    { icon: "data:image/png;base64,YQ==" },
  ])
    await assert.rejects(
      verifyMarks([r], { Wego: { ...icons.Wego, ...changes } }, {}),
    );
  await assert.rejects(
    verifyMarks([r], { Wego: icons.Wego }, { Wego: {} }),
    /Remove completed/,
  );
});

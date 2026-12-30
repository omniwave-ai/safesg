import test from "node:test";
import assert from "node:assert/strict";
import { needsMarkReview, verifyMarks } from "../scripts/verify-marks.mjs";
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

import { anchor, windowFor } from "../scripts/archive-mark.mjs";
test("Use event dates before publication, allowing documented date overrides", () => {
  assert.equal(
    anchor({ occurred: "2016-03-08", disclosed: "2016-04-01" }),
    "2016-03-08",
  );
  assert.equal(
    anchor({ regulatory: { published: "2020-02-01" } }, "2018-03-01"),
    "2018-03-01",
  );
  assert.equal(windowFor("2024-08-31", "20250228235959"), 6);
  assert.equal(windowFor("2024-08-31", "20250301000000"), 24);
  assert.throws(() => windowFor("2024-08-31", "20220830120000"), /Outside/);
});
test("Historical artwork requires a dated page, image and matching incident", async () => {
  const name = "Toh-Shi Printing Singapore",
    rows = records.filter((r) => r.organisation === name);
  assert.equal(rows.length, 2);
  const base = icons[name];
  for (const row of rows) {
    const expected = row.id === "SG-3125" ? base.variants[0] : base;
    assert.equal(expected.incident, row.id);
    assert(brand(row).includes(expected.icon));
  }
  const next = { id: "SG-9999", organisation: name };
  assert.match(brand(next), /initials/);
  await assert.rejects(
    verifyMarks([...rows, next], { [name]: base }, {}),
    /needs logo review/,
  );
  for (const changes of [
    { page: undefined },
    { source: "https://example.com/logo.png" },
    { reviewed: "" },
  ])
    await assert.rejects(
      verifyMarks(rows, { [name]: { ...base, ...changes } }, {}),
    );
});

test("An automatic fallback stays on the worklist until a logo check", async () => {
  const row = { id: "SG-9999", organisation: "New firm" };
  const pending = {
    pending_since: "2026-12-30",
    incidents: [row.id],
    reason: "Initials added automatically.",
  };
  const check = (entry) => verifyMarks([row], {}, { [row.organisation]: entry });
  await check(pending);
  assert.ok(needsMarkReview(pending, [row.id]));
  await assert.rejects(check({ ...pending, reviewed: pending.pending_since }));
  const { pending_since, ...rest } = pending;
  const reviewed = { ...rest, reviewed: pending_since };
  assert.equal(needsMarkReview(reviewed, [row.id]), false);
  assert.ok(needsMarkReview(reviewed, [row.id, "SG-9998"]));
});

test("Recent entries use verified images and CampVision stays tied to 2018", () => {
  for (const id of ["SG-0082", "SG-0083", "SG-0084", "SG-3178", "SG-5119", "SG-5200"]) {
    assert.match(brand(records.find((r) => r.id === id)), /brand official/);
  }
  assert.match(brand({ id: "SG-9999", organisation: "CampVision" }), /initials/);
});

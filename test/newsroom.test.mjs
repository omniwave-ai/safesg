import test from "node:test";
import assert from "node:assert/strict";
import copy from "../src/newsroom.json" with { type: "json" };
import { records, release } from "../scripts/load.mjs";
import { checkNewsroom } from "../scripts/newsroom.mjs";
import { headline, editorial } from "../src/newsroom.js";
import { story } from "../src/heading.js";
import { detail } from "../src/detail.js";
import { incidentHeadline } from "../src/pages.js";
import { esc, impactCSV } from "../src/model.js";
import { prepareHarm } from "../scripts/harm-scores.mjs";
prepareHarm(records);
test("Current headlines agree across the timeline, incident and share title", () => {
  checkNewsroom(records, release.through);
  for (const r of records) {
    const text = headline(r);
    assert.equal(text, incidentHeadline(r));
    assert.ok(
      story(r, { library: {} }).includes("<strong>" + esc(text) + "</strong>"),
      r.id,
    );
    assert.ok(
      detail(r, release.version).includes("<h1>" + esc(text) + "</h1>"),
      r.id,
    );
    if (r.status === "Reported") assert.ok(editorial(r).uncertainty?.trim());
  }
});
test("A source revision, missing label or empty headline stops the build", () => {
  const r = records.find((r) => r.id === "SG-0066");
  for (const item of [
    { ...r, summary: r.summary + " Correction." },
    { ...r, sources: [] },
  ])
    assert.throws(
      () => checkNewsroom([item], release.through),
      /editorial review/,
    );
  for (const patch of [{ uncertainty: null }, { headline: "" }, { deck: null }])
    assert.throws(
      () =>
        checkNewsroom([r], r.disclosed.slice(0, 10), {
          [r.id]: { ...copy[r.id], ...patch },
        }),
      /editorial review/,
    );
});
test("Current and legacy harm assessments have distinct fields", () => {
  const csv = impactCSV(
    records.filter((r) => ["SG-0057", "SG-0056"].includes(r.id)),
  );
  assert.match(
    csv,
    /"potential_harm","harm_coverage","harm_method","legacy_profile_rating"/,
  );
  assert.match(csv, /"High to very high","all","0.2","High"/);
  assert.match(csv, /"Moderate","partial","0.2","Moderate"/);
});

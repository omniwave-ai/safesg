import test from "node:test";
import assert from "node:assert/strict";
import {
  checkVerifiedRelease,
  checkResearchScope,
  checkNewsroomScope,
} from "../scripts/compare.mjs";
import { unpack } from "../scripts/editions.mjs";
const version = "2026-12-19.1";
const { files } = unpack("data/editions/" + version + ".json.gz");
const records = JSON.parse(files["incidents.json"]).records;
const row = (id) => structuredClone(records.find((r) => r.id === id));
const confirm = (url, origin) => ({ url, origin });
const review = (r) => ({
  event: r.title,
  singapore: r.geography.basis,
  evidence: [confirm(r.sources[0].url, r.organisation)],
  compared: {},
});
function check(old, r, note, extra = []) {
  return checkVerifiedRelease(
    old,
    [...old, r],
    version,
    ["data/release.json", "data/incidents/" + r.id + ".json", ...extra],
    { [r.id]: note },
    { [r.id]: { action: "Read the notice", sources: [r.sources[0].url] } },
  );
}
test("New reporting alone cannot split an earlier event into a second ID", () => {
  const past = row("SG-2022"),
    mobile = row("SG-0049");
  const note = review(mobile);
  assert.throws(() => check([past], mobile, note), /compare with SG-2022/);
  note.compared[past.id] = "2021 cloud storage and 2026 support systems";
  check([past], mobile, note);
  const later = { ...mobile, disclosed: "2026-12-19", id: "SG-9000" };
  const explanation = { ...note, compared: { [mobile.id]: "Later article" } };
  assert.throws(
    () => check([mobile], later, explanation),
    /possible follow-up/,
  );
  assert.throws(
    () => check([past], { ...mobile, discovered: null, occurred: null }, note),
    /possible follow-up/,
  );
  assert.throws(
    () => check([past], mobile, note, ["src/app.js"]),
    /Unexpected release file/,
  );
});
test("Shared supplier requires an explicit comparison, unresolved exposure stays on hold", () => {
  const robes = row("SG-0051"),
    vines = row("SG-0052");
  const note = review(vines);
  assert.throws(() => check([robes], vines, note), /compare with SG-0051/);
  note.compared[robes.id] =
    "Different retailers, programmes and notices. Both identify Yotpo.";
  check([robes], vines, note);
  assert.throws(() => check([], robes, review(robes)), /confirmed exposure/);
});
test("Two reports must have distinct origins and an identified Singapore link", () => {
  const r = row("SG-0050"),
    note = review(r);
  note.evidence = r.sources
    .slice(1, 3)
    .map((s) => confirm(s.url, "One statement"));
  assert.throws(() => check([], r, note), /independent originals/);
  note.evidence[1].origin = "Separate regulator confirmation";
  check([], r, note);
  assert.throws(
    () => check([], r, { ...note, singapore: "" }),
    /Singapore link/,
  );
  assert.throws(
    () =>
      check([], r, {
        ...note,
        evidence: [confirm("https://unrelated.invalid/", "Other")],
      }),
    /dated original/,
  );
});

test("External research may only revise touched accounts and close supported requests", () => {
  const rows = [
    { id: "A", sources: [{ role: "Organisation notice" }] },
    { id: "B", sources: [{ role: "Listing metadata" }] },
  ];
  const check = (notes, open) =>
    checkResearchScope(rows, { C: 1 }, notes, ["A", "B", "C"], open);
  check({ A: 2, C: 1 }, ["B", "C"]);
  assert.throws(() => check({ C: 2 }, ["B", "C"]), /Unrelated account/);
  assert.throws(() => check({ C: 1 }, ["C"]), /Only close/);
  assert.throws(() => check({ C: 1 }, ["B"]), /Only close/);
});

test("Verified releases may add reader copy only for the incident in review", () => {
  const r = row("SG-0049");
  check([], r, review(r), ["src/newsroom.json"]);
  const previous = { "SG-0001": { headline: "Earlier story" } };
  checkNewsroomScope(previous, { ...previous, [r.id]: {} }, [r]);
  assert.throws(() => checkNewsroomScope(previous, {}, [r]), /Removed reader copy/);
  assert.throws(() => checkNewsroomScope(previous, { "SG-0001": {} }, [r]), /Unrelated reader copy/);
});

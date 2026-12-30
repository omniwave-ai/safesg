import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import { join } from "node:path";
import { reviewChanges } from "../scripts/harm-review.mjs";
import {
  calculate,
  evidencePacket,
  publicGroups,
  validateDecision,
} from "../scripts/harm-assessor.mjs";
import { fingerprint } from "../scripts/harm-scores.mjs";
import { harmVersion } from "../src/harm-label.js";

// Artificial calibration only. The editorial settings never enter CI.
const weights = [1, 1, 1, 1];
const summary = "Other recipients could see the customers' email addresses.";
const source = "https://example.org/notice";
const sample = (id) => ({
  id,
  organisation: "Example",
  status: "Confirmed",
  summary,
  information: ["Email addresses"],
  updates: [],
  profile: {
    source,
    information_source: source,
    exposure: "Access or sharing",
    facts: {},
    severity: "PRIVATE_MARKER",
  },
  sources: [{ url: source, published: "2026-11-20", publisher: "Example" }],
});
const old = sample("SG-0011"),
  added = sample("SG-0012"),
  unchanged = sample("SG-0013");
const changed = {
  ...old,
  summary: summary + " A separate notice confirms it.",
};
const release = { version: "2026-11-20.2" };
const label = "Customers on the distribution list";
const entry = (row) => ({
  revision: fingerprint(row),
  groups: [{ group: label, score: 25, sources: [0] }],
});
const previous = [old, unchanged];
const baseline = {
  method: harmVersion,
  basis_edition: "2026-11-20.1",
  records: Object.fromEntries(previous.map((r) => [r.id, entry(r)])),
};

function setup(t, rows) {
  const root = fs.mkdtempSync(join(os.tmpdir(), "safesg-auto-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const f of [".local", "data/incidents"])
    fs.mkdirSync(join(root, f), { recursive: true });
  const write = (f, v) =>
    fs.writeFileSync(join(root, f), JSON.stringify(v), { mode: 0o600 });
  const path = join(root, "data/harm-scores.json");
  const config = ".local/harm-review.json";
  write(config, { method: harmVersion, relative_weights: weights });
  write("data/harm-scores.json", baseline);
  write("data/release.json", release);
  for (const row of rows) write("data/incidents/" + row.id + ".json", row);
  const run = (pass, reassess) =>
    reviewChanges(rows, release, previous, baseline, { root, pass, reassess });
  return {
    root,
    read: () => JSON.parse(fs.readFileSync(path)),
    write,
    run,
    config,
  };
}
function decision(packet, prior = []) {
  return {
    id: packet.id,
    priorChecks: prior.map((_, index) => ({
      index,
      finding: "Still supported by the notice.",
    })),
    groups: [
      {
        group: "Customers whose email addresses appeared in a message",
        confirmedFields: ["email addresses"],
        ratings: [1, 2, 1, 2],
        gap: "none",
        reason: "Individual addresses were visible to a bounded audience.",
        evidence: [
          { index: 0, excerpt: summary },
          { index: 0, excerpt: "Other recipients" },
        ],
      },
    ],
  };
}
test("A new record and a correction each get two passes. Public projections omit private reasoning. A retry uses the reviewed results.", (t) => {
  const { run, read, root } = setup(t, [changed, added, unchanged]);
  const calls = [];
  function pass(packet, draft, prior) {
    assert(!JSON.stringify(packet).includes("PRIVATE_MARKER"));
    calls.push([packet.id, !!draft, prior?.length]);
    const result = decision(packet, prior);
    if (!draft) result.groups[0].group = "Draft only";
    return result;
  }
  assert.deepEqual(run(pass), [old.id, added.id]);
  assert.deepEqual(calls, [
    [old.id, false, undefined],
    [old.id, true, 1],
    [added.id, false, undefined],
    [added.id, true, 0],
  ]);
  const data = read();
  assert.deepEqual(data.records[unchanged.id], entry(unchanged));
  assert.equal(data.basis_edition, release.version);
  assert.equal(data.records[old.id].revision, fingerprint(changed));
  const g = data.records[added.id].groups[0];
  assert.deepEqual(g, {
    group: decision(added).groups[0].group,
    score: 38,
    sources: [0],
  });
  assert(!JSON.stringify(data).includes("Draft"));
  const folder = join(root, ".local/harm-reviews");
  assert.equal(fs.readdirSync(folder).length, 2);
  for (const file of fs.readdirSync(folder))
    assert.equal(fs.statSync(join(folder, file)).mode & 0o077, 0);
  run(pass);
  assert.equal(calls.length, 4);
  assert.deepEqual(read(), data);
});

test("A second edit to a draft runs a fresh review without overwriting unrelated work", (t) => {
  const draft = structuredClone(changed);
  const { run, read, write } = setup(t, [draft, unchanged]);
  const pass = (p, _, prior) => decision(p, prior);
  run(pass);
  draft.summary += " A further clarification.";
  write("data/incidents/" + old.id + ".json", draft);
  let calls = 0;
  run((...args) => {
    calls++;
    return pass(...args);
  });
  assert.equal(calls, 2);
  assert.equal(read().records[old.id].revision, fingerprint(draft));
  const manual = read();
  manual.records[unchanged.id].groups[0].score = 34;
  write("data/harm-scores.json", manual);
  assert.throws(() => run(pass), /independent assessment edits/);
  assert.deepEqual(read(), manual);
});

test("Date-only amendments revalidate citations without changing the published groups", (t) => {
  const row = {
    ...old,
    disclosed: "2026-11-17",
    citations: { disclosed: source },
    revisions: [{ field: "disclosed" }],
  };
  const { run, read } = setup(t, [row, unchanged]);
  run(() => assert.fail("No inference needed"));
  assert.deepEqual(read().records[old.id], entry(row));
});

test("Bad or missing model output never installs a partial batch, and only unfinished work is retried", (t) => {
  const { run, read } = setup(t, [changed, added, unchanged]);
  let tries = 0;
  assert.throws(
    () =>
      run((packet, _, prior) => {
        if (packet.id === added.id) {
          tries++;
          throw Error("Private error");
        }
        return decision(packet, prior);
      }),
    /SG-0012 harm review failed/,
  );
  assert.equal(tries, 2);
  assert.deepEqual(read(), baseline);
  run((packet, _, prior) => {
    assert.equal(packet.id, added.id);
    return decision(packet, prior);
  });
  assert.equal(read().records[added.id].revision, fingerprint(added));
});

test("Missing private calibration, a missed prior group and concurrent edits stop publication", (t) => {
  const { run, read, root, config, write } = setup(t, [changed, unchanged]);
  fs.chmodSync(join(root, config), 0o644);
  assert.throws(() => run(() => assert.fail()), /owner-only/);
  fs.chmodSync(join(root, config), 0o600);
  assert.throws(() => run((p) => decision(p)), /harm review failed/);
  assert.throws(
    () =>
      run((p, _, prior) => {
        write("data/incidents/" + old.id + ".json", old);
        return decision(p, prior);
      }),
    /Register changed/,
  );
  assert.deepEqual(read(), baseline);
  fs.rmSync(join(root, config));
  assert.throws(() => run(() => assert.fail()), /Editorial host required/);
});

test("Reject stale, unrelated, unsafe, unsupported and inflated findings", () => {
  const packet = evidencePacket(old);
  for (const override of [
    { group: "<a>private</a>" },
    { group: "example.invalid" },
    { ratings: [1, 1, 4, 2] },
    { ratings: [1, 1, 2] },
    { ratings: [1, 1, 2, 5] },
    { evidence: [{ index: 0, excerpt: "Email addresses" }] },
    { evidence: [{ index: 1, excerpt: summary }] },
    { evidence: [{ index: 0, excerpt: "This was never in the record" }] },
    { gap: "details" },
    { gap: "disruption", ratings: [] },
  ]) {
    const d = decision(packet);
    Object.assign(d.groups[0], override);
    assert.throws(() => validateDecision(packet, d));
  }
  for (const patch of [
    { status: "Reported" },
    { exposure: "Loss of access" },
    { exposure: "Possible exposure" },
    { exposure: "Unknown" },
  ])
    assert.throws(() =>
      validateDecision({ ...packet, ...patch }, decision(packet)),
    );
  assert.throws(() => calculate([1, 2, 3, 4], [0, 1, 2, 3]));
  assert.equal(calculate([4, 4, 4, 4], weights), 100);
});

test("A current evidence gap is a complete review, including mixed exposures", () => {
  const row = {
    ...old,
    summary: summary + " The remaining records may have been accessible.",
  };
  const packet = { ...evidencePacket(row), exposure: "Possible exposure" };
  const d = decision(packet);
  d.groups[0].evidence = [{ index: 0, excerpt: summary }];
  d.groups.push({
    ...d.groups[0],
    group: "Other customers",
    confirmedFields: [],
    gap: "exposure",
    ratings: [],
    evidence: [
      { index: 0, excerpt: "The remaining records may have been accessible." },
    ],
  });
  assert.throws(() => publicGroups(packet, d, weights), /mixed exposure/);
  packet.sources[0].texts.push(
    "No evidence showed that anyone accessed the files.",
  );
  d.groups[0].evidence.push({ index: 0, excerpt: "anyone accessed the files" });
  assert.throws(() => publicGroups(packet, d, weights), /mixed exposure/);
  d.groups[0].evidence.pop();
  packet.sources[0].texts.push("Recipients saw these email addresses.");
  d.groups[0].evidence.push({
    index: 0,
    excerpt: "Recipients saw these email addresses.",
  });
  const [, gap] = publicGroups(packet, d, weights);
  assert.deepEqual(gap, {
    group: "Other customers",
    gap: "exposure",
    score: null,
    sources: [0],
  });
});

test("Only dated assessment evidence is eligible, with original source indexes retained", () => {
  const row = {
    ...old,
    sources: [
      {
        url: "https://example.org/list",
        role: "Listing metadata",
        published: "2026-11-12",
        scope: summary,
      },
      { url: "https://example.org/undated", scope: summary },
      ...old.sources,
    ],
    figures: [
      {
        label: "Recipients",
        unit: "people",
        qualifier: "about",
        value: 8,
        source,
      },
    ],
  };
  const packet = evidencePacket(row);
  assert.deepEqual(
    packet.sources.map((s) => s.index),
    [2],
  );
  assert(packet.sources[0].texts.includes("Recipients about 8 people"));
});

test("Minimum exposure requires a linked affirmative passage and bounded factors", () => {
  const packet = evidencePacket(old);
  packet.sources[0].texts.push(
    "The files may have contained passport numbers.",
    "The intruder also copied salary details."
  );
  const d = decision(packet);
  const g = d.groups[0];
  g.evidence.push({ index: 0, excerpt: "contained passport numbers" });
  g.confirmedFields = ["passport numbers"];
  assert.throws(() => validateDecision(packet, d), /confirmed passage/);
  g.evidence.pop();
  g.evidence.push({ index: 0, excerpt: "The intruder also copied salary details." });
  g.confirmedFields = ["email addresses", "salary details"];
  assert.throws(() => validateDecision(packet, d), /confirmed passage/);
  g.confirmedFields = ["email addresses"];
  g.evidence.pop();
  g.ratings = [3, 4, 1, 4];
  assert.throws(() => validateDecision(packet, d), /contact evidence/);
  g.ratings = [1, 2, 1, 2];
  assert.deepEqual(Object.keys(publicGroups(packet, d, weights)[0]), ["group","score","sources"]);
});

test("Only current research passages from a matching dated source reach the reviewer", () => {
  const note = {revision:fingerprint(old),facts:[
    {url:source,text:"Two customers confirmed that their names and phone numbers appeared together."},
    {url:source+"/other",text:"Unrelated evidence."},
  ]};
  const texts=evidencePacket(old,note).sources[0].texts;
  assert(texts.includes(note.facts[0].text));
  assert(!texts.includes(note.facts[1].text));
  assert(!evidencePacket(changed,note).sources[0].texts.includes(note.facts[0].text));
});

test("Explicit reassessments include current notes and survive draft retries", t => {
  const {run, write, read} = setup(t,[old,unchanged]);
  const note = {revision:fingerprint(old),facts:[{url:source,text:"A later notice confirmed the same details."}]};
  write("data/incident-context.json", {[old.id]:note});
  let calls = 0;
  const pass = (p, _, prior) => {
    calls++;
    assert.equal(p.id,old.id);
    assert(p.sources[0].texts.includes(note.facts[0].text));
    return decision(p,prior);
  };
  assert.throws(()=>run(pass,["SG-9999"]),/Unknown reassessment/);
  assert.deepEqual(run(pass,[old.id]),[old.id]);
  const initial = read();
  run(pass);
  assert.deepEqual(read(),initial);
  assert.equal(calls,2);
  note.facts[0].text += " The first notice has been corrected.";
  write("data/incident-context.json", {[old.id]:note});
  run(pass);
  assert.equal(calls,4);
});

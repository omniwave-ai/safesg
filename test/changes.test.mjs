import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildEditions, unpack } from "../scripts/editions.mjs";
import { buildChanges } from "../scripts/changes.mjs";
import { compareEditions, changesCSV } from "../src/edition-changes.js";

function directory(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "safesg-changes-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("All adjacent comparisons agree with the archive. Listing year shifts use shared IDs.", (t) => {
  const dir = directory(t);
  const latest = fs
    .readdirSync("data/editions")
    .filter((n) => n.endsWith(".json.gz"))
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
    .at(-1);
  const { files } = unpack("data/editions/" + latest);
  const { editions } = buildEditions(files, dir);
  const { editionChanges, updates } = buildChanges(editions, dir);
  for (let i = 0; i < editions.length - 1; i++) {
    const { added, revised, retired } = compareEditions(
      editionChanges,
      editions[i + 1].version,
      editions[i].version,
    );
    assert.deepEqual({ added, revised, removed: retired }, editions[i].changes);
  }
  const diff = compareEditions(editionChanges, "2026-12-14.7", "2026-12-16.5");
  assert.deepEqual(
    [diff.shared, diff.earlier, diff.added, diff.revised, diff.retired],
    [402, 49, 3, 402, 1],
  );
  assert.equal(diff.rows.filter((r) => r.moved).length, 49);
  assert.equal(changesCSV(diff).trimEnd().split("\r\n").length, 407);
  assert.match(changesCSV(diff), /"PDPC publication".*"Disclosure","true"/);
  assert.throws(() => compareEditions(editionChanges, diff.after, diff.before));
  assert.throws(() => compareEditions(editionChanges, "unknown", diff.after));
  assert.doesNotMatch(updates, /<pubDate>/);
  const guids = [...updates.matchAll(/<guid [^>]*>([^<]+)<\/guid>/g)].map(
    (m) => m[1],
  );
  assert.equal(guids.length, new Set(guids).size);
  assert(guids.some((g) => g.startsWith("urn:safesg:update:")));
  assert(guids.some((g) => g.startsWith("urn:safesg:revision:")));
  assert.equal(updates, buildChanges(editions, dir).updates);
  const change = (before, after, id) =>
    compareEditions(editionChanges, before, after).rows.find(
      (row) => row.id === id,
    );
  const myRepublic = change("2026-12-19.2", "2026-12-19.3", "SG-0049");
  assert.match(
    myRepublic.highlight.text,
    /emailed affected mobile customers on 17 December/,
  );
  assert.ok(updates.includes(myRepublic.highlight.text));
  assert.ok(
    updates.includes(
      "urn:safesg:revision:93816f0a1f2a7b261104b952a281867de087d798ca33744e614e5c8f6df53c12",
    ),
  );
  assert.equal(
    myRepublic.highlight.source,
    "https://myrepublic.net/sg/data-breach-faq/",
  );
  const chicha = change("2026-12-16.8", "2026-12-19.3", "SG-2029");
  assert.match(chicha.highlight.text, /19 June 2024/);
  assert.match(chicha.highlight.source, /^https:\/\/links\.sgx\.com\//);
  const notices = compareEditions(
    editionChanges,
    "2026-12-19.3",
    "2026-12-19.4",
  );
  assert.deepEqual([notices.revised, notices.guidance], [0, 2]);
  assert.deepEqual(notices.rows.map((r) => r.id).sort(), [
    "SG-0006",
    "SG-0048",
  ]);
  for (const row of notices.rows) {
    assert.deepEqual(row.fields, ["notice"]);
    assert.match(row.highlight.source, /^https:\/\/www\.straitstimes\.com\//);
    assert.ok(changesCSV(notices).includes(row.highlight.text));
  }
});

test("Reverted changes disappear, and dated updates stay distinct from edition dates", (t) => {
  const dir = directory(t);
  const source = "https://www.pdpc.gov.sg/notice?a=1&b=2";
  const record = {
    id: "SG-1111",
    organisation: "A & B",
    disclosed: "2025-01-15",
    updates: [{ date: "2025-03-01", text: "Reviewed & updated.", source }],
    revisions: [
      {
        field: "profile",
        edition: "2026-01-01.1",
        reason: "Scoring only",
        source,
      },
      { field: "summary", edition: "2026-01-01.1", reason: "Missing evidence" },
    ],
  };
  const editions = [1, 2, 3, 4].map((i) => {
    const version = "2026-01-01." + i;
    fs.mkdirSync(path.join(dir, version));
    fs.writeFileSync(
      path.join(dir, version, "incidents.json"),
      JSON.stringify({
        records: [
          i === 2
            ? { ...record, disclosed: "2024-03-01" }
            : i === 4
              ? { ...record, citations: { disclosed: source } }
              : record,
        ],
      }),
    );
    return { version, path: version, compiled: "2026-01-01" };
  });
  const { editionChanges, updates } = buildChanges(
    [...editions].reverse(),
    dir,
  );
  assert.equal(
    compareEditions(editionChanges, editions[0].version, editions[1].version)
      .earlier,
    1,
  );
  assert.deepEqual(
    compareEditions(editionChanges, editions[0].version, editions[2].version)
      .rows,
    [],
  );
  const citationOnly = compareEditions(
    editionChanges,
    editions[2].version,
    editions[3].version,
  );
  assert.deepEqual(citationOnly.rows[0].fields, ["citations"]);
  assert.match(changesCSV(citationOnly), /"citations"/);
  assert.match(updates, /A &amp; B · Update on 2025-03-01/);
  assert.match(updates, /edition 2026-01-01\.1 \(compiled 2026-01-01\)/);
  assert.match(updates, /a=1&amp;b=2/);
  assert.doesNotMatch(updates, /Scoring only|Missing evidence/);
  assert.equal(updates.match(/<item>/g).length, 1);
});

test("Rechecking a notice alone changes nothing and an obsolete revision never explains a later comparison", (t) => {
  const dir = directory(t);
  const source = "https://example.org/update";
  const snapshots = ["Old", "Old", "Interim", "Final"].map((summary, i) => {
    const version = "2026-01-01." + (i + 1);
    const id = "SG-1234";
    const revisions =
      i < 2
        ? []
        : [
            {
              edition: "2026-01-01.3",
              field: "summary",
              reason: "Interim announcement.",
              source,
            },
          ];
    fs.mkdirSync(path.join(dir, version));
    fs.writeFileSync(
      path.join(dir, version, "incidents.json"),
      JSON.stringify({
        records: [
          {
            id,
            organisation: "Example",
            disclosed: "2025-03-01",
            summary,
            revisions,
          },
        ],
      }),
    );
    fs.writeFileSync(
      path.join(dir, version, "notices.json"),
      JSON.stringify([
        {
          id,
          review: {
            help: "Call the organisation.",
            reviewed: "2026-01-0" + (i + 1),
          },
        },
      ]),
    );
    return { version, path: version, compiled: "2026-01-01" };
  });
  const { editionChanges: index } = buildChanges([...snapshots].reverse(), dir);
  const diff = (a, b) =>
    compareEditions(index, snapshots[a].version, snapshots[b].version);
  assert.deepEqual(diff(0, 1).rows, []);
  assert.equal(diff(0, 2).rows[0].highlight.text, "Interim announcement.");
  assert.equal(diff(0, 3).rows[0].highlight, undefined);
  assert.equal(diff(2, 3).rows[0].highlight, undefined);
});

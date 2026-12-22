import { test } from "node:test";
import assert from "node:assert/strict";
import { sourceLedger } from "../scripts/source-history.mjs";

const edition = (n) => ({ version: "2026-12-14." + n, compiled: "2026-12-15" });
const url = "https://example.org/citation";
const source = { publisher: "Example", url, published: "2025-02-01" };
const a = { id: "SG-0001", sources: [source] };
const b = { id: "SG-0002", sources: [{ ...source, date_basis: "updated" }] };
const check = { id: a.id, url, checked: "2025-12-01" };

test("a restored citation keeps its original date and reviews stay with the exact record", () => {
  const h = sourceLedger();
  h.observe(edition(7), [a]);
  h.observe(edition(8), [b]);
  h.observe(edition(9), [a, b]);
  h.observe(edition(10), [a, { ...b, sources: [source] }]);
  const { citations, csv } = h.publish(
    [a, b],
    [{ ...check, checked: "2025-12-02" }, check],
  );
  assert.deepEqual(citations[a.id], [
    ["2026-12-14.7", "2026-12-15", "2025-12-02"],
  ]);
  assert.deepEqual(citations[b.id], [
    ["2026-12-14.8", "2026-12-15", undefined],
  ]);
  for (const k of ["baseline", "removed", "added", "restored", "metadata"])
    assert.equal(csv.split('"' + k + '"').length, 2);
  assert.match(csv, /"","2025-02-01"/);
  assert.match(csv, /2025-12-01 \| 2025-12-02/);
  assert.throws(() => h.publish([a], [check, check]), /Duplicate/);
  assert.throws(
    () => h.publish([a], [{ ...check, url: url + "x" }]),
    /must reference/,
  );
  assert.throws(
    () => h.publish([a], [{ ...check, checked: "2025-02-29" }]),
    /Invalid/,
  );
});
test("no invented first appearance during the build before a new release is frozen", () => {
  const h = sourceLedger();
  h.observe(edition(7), [b]);
  const pre = h.publish([a], [check]);
  assert.deepEqual(pre.citations[a.id], [null]);
  assert(!pre.csv.includes(check.checked));
  h.observe(edition(8), [a, b]);
  assert.equal(h.publish([a], [check]).citations[a.id][0][2], check.checked);
});

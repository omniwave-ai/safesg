import { test } from "node:test";
import assert from "node:assert/strict";
import { directLinks } from "../scripts/web-pages.mjs";
import { editionDay } from "../scripts/editions.mjs";
test("Resolve real page anchors only and retain file references", () => {
  const known = new Set(["", "incidents/SG-0012", "methodology", "read"]);
  const clean = (s) => directLinks(s, "organisations/example", known);
  assert.equal(
    clean('<a href="../incidents/SG-0012.html#details">'),
    '<a href="/incidents/SG-0012#details" data-file-href="../incidents/SG-0012.html#details">',
  );
  assert.match(
    clean('<a href="../index.html#method">'),
    /href="\/methodology"/,
  );
  for (const s of [
    "<script>const a='<a href=\"../read.html\">'</script>",
    '<a href="../read.html" download>',
    '<a href="https://example.org/read.html">',
    '<a href="../missing.html">',
  ])
    assert.equal(clean(s), s);
});
test("Sitemap preserves edit days without shifting unchanged editions to build time", () => {
  assert.equal(
    editionDay({ version: "2026-12-25.6", compiled: "2026-12-25" }),
    "2026-12-28",
  );
  assert.equal(
    editionDay({ version: "unknown", compiled: "2026-12-25" }),
    "2026-12-25",
  );
});

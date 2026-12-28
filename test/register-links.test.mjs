import assert from "node:assert/strict";
import test from "node:test";
import { homeReading, readerIntro } from "../src/register-links.js";
import { records } from "../scripts/load.mjs";

const links = (markup) =>
  [...markup.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);

test("homepage reading links lead directly to named incident records", () => {
  const html = homeReading();
  const paths = links(html);
  const cases = paths.filter((p) => p.startsWith("/incidents/"));
  assert.equal(new Set(cases).size, 3);
  for (const path of cases) {
    const record = records.find((r) => r.id === path.split("/").pop());
    assert.ok(record, path);
    assert.ok(html.includes(record.organisation), record.organisation);
  }
  for (const path of ["/collections", "/read", "/research", "/methodology"])
    assert.ok(paths.includes(path));
  assert.ok(paths.every((p) => p.startsWith("/") && !p.includes(".html")));
});

test("reader navigation provides clean routes and the release cutoff", () => {
  const html = readerIntro(99, "1 Jan 2027");
  assert.match(html, /99 incidents recorded through 1 Jan 2027/);
  const paths = links(html);
  for (const path of [
    "/sectors/healthcare",
    "/sectors/financial-services",
    "/sectors/education",
    "/topics/vendor-breaches",
    "/topics/pdpc-enforcement",
    "/topics/ransomware",
    "/year/2026",
    "/collections",
    "/research",
  ])
    assert.ok(paths.includes(path), path);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { records } from "../scripts/load.mjs";
import { collections } from "../src/collections.js";
import { listingDate } from "../src/model.js";
import { supplierLinks } from "../src/suppliers.js";

const [directory, ...pages] = collections(records);
test("Every collection has a working art plate, editorial comparison and static record links", () => {
  assert.equal(directory.path, "/collections");
  assert.equal(pages.length, 7);
  for (const page of [directory, ...pages]) {
    assert.equal(page.html.match(/<h1>/g)?.length, 1);
    assert.match(page.html, /href="\/methodology"/);
    const art = [
      ...page.html.matchAll(/src="\/__collection_plates__\/([^"]+)"/g),
    ];
    assert.ok(art.length);
    for (const [, file] of art)
      assert.ok(existsSync("src/design/plates/" + file));
    if (page === directory) continue;
    assert.ok(directory.html.includes('href="' + page.path + '"'));
    assert.match(page.html, /collection-analysis"><div>\s*<h2>/);
    const rendered = [
      ...page.html
        .split('<h2 id="records">')[1]
        .matchAll(/href="\/incidents\/(SG-\d+)"/g),
    ].map((m) => m[1]);
    assert.deepEqual(rendered, page.ids);
    assert.equal(new Set(rendered).size, page.ids.length);
    for (const [, fragment] of page.html.matchAll(/href="#([^"]+)"/g))
      assert.ok(page.html.includes('id="' + fragment + '"'));
  }
});
test("Collection membership respects PDPC publication dates, listing dates and cited supplier links", () => {
  const members = (path) => new Set(pages.find((p) => p.path === path).ids);
  const cohort = (fn) => new Set(records.filter(fn).map((r) => r.id));
  assert.deepEqual(
    members("/topics/vendor-breaches"),
    new Set(supplierLinks(records).map((x) => x.id)),
  );
  assert.deepEqual(
    members("/topics/ransomware"),
    cohort((r) => r.category === "Ransomware"),
  );
  assert.deepEqual(
    members("/year/2026"),
    cohort((r) => listingDate(r).startsWith("2026")),
  );
  const pdpc = pages.find((p) => p.path === "/topics/pdpc-enforcement");
  assert.deepEqual(
    new Set(pdpc.ids),
    cohort((r) => r.regulatory?.publication_url),
  );
  const dates = [...pdpc.html.matchAll(/datetime="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(
    dates,
    records
      .filter((r) => r.regulatory?.publication_url)
      .map((r) => r.regulatory.published)
      .sort()
      .reverse(),
  );
  for (const [slug, sector] of [
    ["education", "Education"],
    ["healthcare", "Healthcare"],
    ["financial-services", "Finance"],
  ])
    assert.deepEqual(
      members("/sectors/" + slug),
      cohort((r) => r.sector === sector),
    );
});

test("Each collection offers a distinct optional review question without hiding its records", () => {
  const questions = new Set();
  for (const page of pages) {
    const prompt = page.html.match(
      /<details class="collection-question"><summary>For [^<]+<\/summary><p>([^<]+\?)<\/p><\/details>/,
    );
    assert.ok(prompt, page.path);
    questions.add(prompt[1]);
    assert.ok(prompt.index < page.html.indexOf('<h2 id="records">'));
  }
  assert.equal(questions.size, pages.length);
});

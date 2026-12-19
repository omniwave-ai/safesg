import test from "node:test";
import assert from "node:assert/strict";
import { records, release } from "../scripts/load.mjs";
import { heading, registerSize } from "../src/heading.js";
import { detail } from "../src/detail.js";
import { newsroom } from "../src/reference.js";
import { researchPage } from "../src/research.js";
test("The timeline explains the register and labels its size separately", () => {
  const intro = heading(records, release.through, []);
  assert.match(intro, /Data breaches linked to Singapore/);
  assert.match(intro, /SafeSG is an open register/);
  assert.doesNotMatch(intro, /incidents as of/);
  assert.match(
    registerSize(records.length, release.through),
    new RegExp(records.length + " records in the register"),
  );
});
test("Reader status stays separate from regulatory history and possible exposure", () => {
  for (const r of records) {
    const html = detail(r, release.version);
    assert.ok(html.includes("<span>" + r.status + "</span>"), r.id);
    if (r.status === "Reported" && r.profile.exposure === "Possible exposure") {
      assert.doesNotMatch(
        html,
        /information was outside the intended controls/,
      );
      assert.match(html, /remains unclear whether/);
    }
  }
});
test("Newsroom links two listing populations and treats starts separately", () => {
  const page = newsroom(records, release);
  const disclosures = records.filter((r) => r.disclosed).length;
  assert.ok(
    page.includes(
      'href="#data?basis=disclosure"><b>' + disclosures + "</b> use",
    ),
  );
  assert.ok(
    page.includes(
      'href="#data?basis=pdpc">other <b>' + (records.length - disclosures),
    ),
  );
  assert.match(page, /Across both groups/);
  assert.ok(
    researchPage(release, []).includes(
      "releases/" + release.version + "/geography.csv",
    ),
  );
});

import { supplierLinks, relatedNotices } from "../src/suppliers.js";
test("Cited providers connect services without joining unrelated events", () => {
  const get = (id) => records.find((r) => r.id === id);
  const links = supplierLinks(records);
  for (const row of links)
    assert.ok(get(row.id).sources.some((s) => s.url === row.source));
  assert.equal(relatedNotices(get("SG-0045"), records), "");
  const robinsons = relatedNotices(get("SG-0051"), records);
  assert.match(robinsons, /Other notices involving Yotpo/);
  assert.match(robinsons, /href="#SG-0052"/);
  assert.doesNotMatch(robinsons, /href="#SG-0051"/);
  assert.match(relatedNotices(get("SG-0052"), records), /Robinsons.*Reported/);
  assert.equal(relatedNotices(get("SG-0051"), [get("SG-0051")]), "");
});
import { creditLine } from "../src/credit.js";
test("Acknowledgements require a matching revision, an approved handle and affirmative permission", () => {
  const r = { id: "SG-0001", revisions: [{ edition: "2026-12-19.2" }] };
  const c = {
    id: r.id,
    edition: r.revisions[0].edition,
    handle: "example-reader",
    optIn: true,
  };
  assert.match(creditLine(r, [c]), /@example-reader/);
  for (const bad of [
    { optIn: false },
    { edition: "other" },
    { handle: "person@example.org" },
    { id: "SG-0002" },
  ])
    assert.equal(creditLine(r, [{ ...c, ...bad }]), "");
});

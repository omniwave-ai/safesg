import { test } from "node:test";
import assert from "node:assert/strict";
import { records, release } from "../scripts/load.mjs";
import { prepareHarm } from "../scripts/harm-scores.mjs";
import { harmGroups, harmCoverage, timelineScore } from "../src/harm-label.js";
import { detail } from "../src/detail.js";
import { esc, format } from "../src/model.js";
import { reviews } from "../src/notices.js";
import { claims, labels } from "../src/claims.js";
prepareHarm(records);
test("Each incident has one dated timeline, sourced assessments and a readable account without raw ratings", () => {
  for (const r of records) {
    const html = detail(r, release.version);
    const [front, technical] = html.split(
      '<details class="explain research-detail">',
    );
    assert(technical, r.id);
    if (reviews[r.id]?.what)
      assert(front.includes(esc(reviews[r.id].what)), r.id);
    assert(
      !front.includes("What happened when") && !front.includes("notice-dates"),
      r.id,
    );
    assert(
      !/\b\d+\/100|>Unknown<|>Insufficient information<|>Actor<|>Action<|>Asset<|>Count unknown</.test(
        front,
      ),
      r.id,
    );
    assert(
      front.includes(
        (r.disclosed
          ? "Disclosed "
          : r.regulatory.outcome === "Voluntary undertaking"
            ? "PDPC undertaking published "
            : "PDPC decision published ") +
          format(r.disclosed || r.regulatory.published),
      ),
      r.id,
    );
    assert.equal((front.match(/<h2>Timeline<\/h2>/g) || []).length, 1, r.id);
    const times = Array.from(
      front.matchAll(/class=milestone><time datetime="([^"]+)"/g),
      (m) => m[1],
    );
    const expected = claims(r)
      .filter((c) => labels[c.key] && c.value)
      .map((c) => c.value)
      .concat(r.updates.map((u) => u.date))
      .sort();
    assert.deepEqual(times, expected, r.id);
    for (const s of r.sources)
      assert(front.includes('href="' + esc(s.url) + '"'), r.id);
    const groups = harmGroups(r);
    const levels = new Set(groups.map((x) => x.band).filter(Boolean));
    const marked = Array.from(
      front.matchAll(/class="harm-level"[^>]*>([^<]+)<\/strong>/g),
      (m) => m[1],
    );
    assert.deepEqual(new Set(marked), levels, r.id);
    if (harmCoverage(r) === "partial" || !levels.size)
      assert.equal(timelineScore(r), "", r.id);
    if (levels.size === 1 && harmCoverage(r) !== "partial")
      assert.equal(marked.length, 1, r.id);
    for (const g of groups) {
      assert(technical.includes(esc(g.group)), r.id);
      if (g.score != null) assert(technical.includes(g.score + "/100"), r.id);
      for (const url of g.urls)
        assert(technical.includes('href="' + esc(url) + '"'), r.id);
    }
    const impact = front.indexOf('class="ip-card"');
    const guide = front.indexOf('href="#guide">Breach guide');
    const advice = front.indexOf('class="reader"');
    assert(impact >= 0 && guide > impact, r.id);
    if (advice !== -1) assert(advice > impact && advice < guide, r.id);
    assert(!front.includes("<h2>Breach guidance</h2>"), r.id);
    assert(!html.includes("undefined"), r.id);
  }
});
test("Top-level language preserves exposure uncertainty, local scope and population units", () => {
  const show = (id) =>
    detail(
      records.find((r) => r.id === "SG-" + id),
      release.version,
    ).split('class="reader"')[0];
  assert.match(show("0049"), /broadband only were unaffected/);
  assert.match(show("0048"), /38,000 people may be affected/);
  for (const id of ["0043", "0009", "3344", "5354"])
    assert.match(show(id), /Who may be affected/, id);
  assert.match(show("1283"), /PDPC undertaking published/);
  assert.match(
    show("3225"),
    /5,561 customers across markets[\s\S]+4,474 people in Singapore/,
  );
  assert.doesNotMatch(show("3101"), /Major ·|120,747 Singapore/);
  assert.equal((show("2010").match(/>Very high<\/strong>/g) || []).length, 1);
  assert.match(
    show("0050"),
    /Moderate[\s\S]*contact records[\s\S]*High[\s\S]*linked financial accounts/,
  );
});

test("The figures and lead distinguish people at risk from those who reset passwords or opened mail", () => {
  const show = (id) =>
    detail(
      records.find((r) => r.id === "SG-" + id),
      release.version,
    ).split('class="reader"')[0];
  assert.match(
    show("2032"),
    /1,560 users[\s\S]*passwords were reset · 419 users/,
  );
  assert.match(
    show("3087"),
    /disclosed over 165,000 ValueClub members’ details to other members[\s\S]*165,306 members/,
  );
  assert.match(
    show("5264"),
    /applicants whose details were at risk[\s\S]*297 applicants/,
  );
  assert.match(show("3218"), /153 people at risk[\s\S]*108 of them/);
});

test("The help link uses the notice or report that gives the advice", async () => {
  const { noticeDetail, reviews } = await import("../src/notices.js");
  const expected = { "SG-0010": 5, "SG-0048": 3, "SG-0049": 4, "SG-5198": 3 };
  for (const r of records) {
    const links = [];
    noticeDetail(r, (url) => {
      links.push(url);
      return "";
    });
    for (const url of links) assert(reviews[r.id].sources.includes(url), r.id);
    if (expected[r.id])
      assert.deepEqual(links, [r.sources[expected[r.id] - 1].url], r.id);
  }
});

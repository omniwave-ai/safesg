import { caseArt } from "../src/case-art.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { records, release } from "../scripts/load.mjs";
import { prepareHarm } from "../scripts/harm-scores.mjs";
import { harmGroups, harmCoverage, timelineScore } from "../src/harm-label.js";
import { detail, locationText } from "../src/detail.js";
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

    const times = Array.from(
      front.matchAll(/class="event" data-date="([^"]+)"/g),
      (m) => m[1],
    );
    const expected = claims(r)
      .filter((c) => labels[c.key] && c.value)
      .map((c) => c.value)
      .concat(r.updates.map((u) => u.date))
      .sort();
    assert.deepEqual(times, expected, r.id);
    assert.equal(
      front.includes("<h2>Timeline</h2>"),
      expected.length > 1,
      r.id,
    );
    assert.deepEqual(
      [...front.matchAll(/class=milestone><time datetime="([^"]+)"/g)].map(
        (m) => m[1],
      ),
      [...new Set(expected.map((d) => d.slice(0, 10)))],
      r.id,
    );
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
    const advice = front.indexOf('class="reader-action"');
    assert(advice >= 0 && guide > advice && impact > guide, r.id);
    assert.equal((html.match(/href="#guide"/g)||[]).length,1,r.id);
    assert.equal((front.match(/What you can do/g)||[]).length,1,r.id);
    assert(!front.includes("clinic using the number on your appointment letter"), r.id);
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
  assert.match(show("0049"), /18,450 broadband-only customers/);
  assert.doesNotMatch(show("0049"), /broadband only were unaffected/);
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

import { loadNotes, validateNotes } from "../scripts/incident-context.mjs";
test("Every current incident renders the reviewed facts and locators against its own sources", () => {
  const notes = loadNotes();
  validateNotes(records, notes);
  for (const r of records) {
    const note = notes[r.id];
    const html = detail(r, release.version, [], [], note);
    assert(html.includes('class="case-notes"'), r.id);
    for (const f of note.facts) {
      if (f.heading)
        assert(html.includes("<h3>" + esc(f.heading) + "</h3>"), r.id);
      assert(html.includes(esc(f.text)), r.id);
      const locs = [
        ...new Set(
          note.facts.filter((x) => x.url === f.url).map((x) => x.locator),
        ),
      ];
      assert(html.includes(esc(locationText(locs))), r.id);
    }
  }
});
test("Intake rejects missing, mismatched, stale and unsourced notes", () => {
  const r = records[0],
    a = loadNotes()[r.id];
  for (const bad of [
    null,
    { ...a, uuid: "other" },
    { ...a, facts: [] },
    { ...a, revision: "old" },
    ...["url", "locator", "kind", "text"].map((k) => ({
      ...a,
      facts: [{ ...a.facts[0], [k]: "" }],
    })),
  ]) {
    assert.throws(() => validateNotes([r], { [r.id]: bad }));
  }
  assert.throws(() =>
    validateNotes([{ ...r, summary: r.summary + " Revised." }], { [r.id]: a }),
  );
});

test("Shared decision locators retain gaps and named sections", () => {
  assert.equal(
    locationText([
      "PDPC decision, paragraphs 9–14, 19",
      "PDPC decision, paragraphs 14–15",
      "PDPC decision, paragraph 16",
      "PDPC decision, paragraph 19",
    ]),
    "PDPC decision, paragraphs 9–16, 19",
  );
  assert.equal(
    locationText([
      "PDPC undertaking, Background",
      "PDPC undertaking, Background and Voluntary Undertaking",
      "PDPC undertaking, Remedial Actions",
    ]),
    "PDPC undertaking, Background · Voluntary Undertaking · Remedial Actions",
  );
  assert.equal(
    locationText(["Joint statement, paragraphs 1–3", "Joint statement, paragraph 2", "Joint statement, paragraphs 6–7"]),
    "Joint statement, paragraphs 1–3, 6–7",
  );
  assert.equal(
    locationText(["Joint statement, paragraph 1", "PDPC decision, paragraph 2"]),
    "Joint statement, paragraph 1 · PDPC decision, paragraph 2",
  );
  assert.equal(
    locationText(["Opening statement", "Page 2"]),
    "Opening statement · Page 2",
  );
});

test("Long accounts follow the evidence in editorial order and keep the source for each section", () => {
  const r = records.find((r) => r.id === "SG-3225");
  const a = loadNotes()[r.id];
  const fact = { ...a.facts[0], url: r.regulatory.publication_url };
  delete fact.heading;
  const facts = [
    {
      ...fact,
      heading: "Payments stopped",
      text: "First observation.",
      kind: "signal",
    },
    { ...fact, text: "First response.", kind: "response" },
    {
      ...fact,
      heading: "A later review",
      text: "Later finding.",
      kind: "finding",
      url: r.sources[0].url,
    },
  ];
  const note = { ...a, facts };
  validateNotes([r], { [r.id]: note });
  const html = detail(r, release.version, [], [], note)
    .split('class="case-notes"').at(-1)
    .split("</section>")[0];
  assert.match(
    html,
    /<h3>Payments stopped<\/h3><p>First observation\.<\/p><p>First response\.[\s\S]*data-source="3"[\s\S]*<h3>A later review<\/h3><p>Later finding\.[\s\S]*data-source="1"/,
  );
  for (const heading of ["", "<b>Title</b>", " x "]) {
    const bad = { ...note, facts: [{ ...fact, heading }] };
    assert.throws(() => validateNotes([r], { [r.id]: bad }));
  }
  assert.throws(() =>
    validateNotes([r], { [r.id]: { ...note, facts: [facts[1], facts[2]] } }),
  );
});

test("The order and card breakdown excludes the geographic subset and requires exact totals", () => {
  const r = records.find((r) => r.id === "SG-3225");
  const chart = (record) =>
    detail(record, release.version)
      .split('<figure class="customer-chart">')[1]
      ?.split("</figure>")[0];
  assert.match(chart(r), /4,817[\s\S]*556[\s\S]*188/);
  assert.doesNotMatch(chart(r), /4,474/);
  const levels = new Set(harmGroups(r).map((g) => g.band));
  if (levels.size === 1 && timelineScore(r)) {
    assert.match(detail(r, release.version), /All three customer groups/);
    assert.doesNotMatch(chart(r), /class="harm-level"/);
  } else if (harmCoverage(r) === "all") {
    assert.equal(chart(r).match(/class="harm-level"/g)?.length, 3);
  }
  assert.equal(
    chart({ ...r, impact: { ...r.impact, value: 5562 } }),
    undefined,
  );
  assert.equal(
    chart({
      ...r,
      figures: r.figures.map((f) => ({ ...f, qualifier: "about" })),
    }),
    undefined,
  );
});

test("Case illustrations follow the recorded category and fall back to a neutral review", () => {
  const variants = new Set();
  for (const r of records) {
    const art = caseArt(r.category);
    assert.match(art, /aria-hidden="true"/);
    variants.add(art.replace(/data-scene="[^"]+"/, ""));
  }
  assert.equal(variants.size, 8);
  assert.equal(caseArt("Under investigation"), caseArt("Unknown"));
  assert.equal(caseArt("Email disclosure"), caseArt("Misdirected email"));
  assert.equal(caseArt("Ransomware"), caseArt("Data encryption"));
  assert.equal(caseArt("Database access"), caseArt("Unauthorised access"));
});

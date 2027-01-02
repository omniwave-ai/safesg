import { test } from "node:test";
import assert from "node:assert/strict";
import {
  activeGuidance,
  guidanceList,
  singaporeDay,
} from "../src/advisories.js";
import cards from "../data/advisories.json" with { type: "json" };
test("Advice expires on Singapore calendar boundaries and has an approved audience", () => {
  assert.equal(singaporeDay(Date.parse("2026-12-23T16:00:00Z")), "2026-12-24");
  for (const card of cards) {
    assert.ok(activeGuidance(card.reviewed).includes(card));
    assert.doesNotMatch(guidanceList(card.reviewed), /Review by/i);
    assert.ok(activeGuidance(card.until).includes(card));
    const next = new Date(Date.parse(card.until) + 86400000)
      .toISOString()
      .slice(0, 10);
    assert.ok(!activeGuidance(next).includes(card));
    if (card.incident)
      assert.ok(guidanceList(card.reviewed).includes(card.incident));
  }
  assert.doesNotMatch(guidanceList("2100-01-01"), /safety-note/);
});

import { checkGuidance, checkNewGuidance } from "../scripts/guidance.mjs";
test("Sourced preliminary notices and authority advisories can ship without a confirmed incident", () => {
  const mas = cards.find(c => c.publisher === "MAS and CSA");
  const preliminary = cards.filter(c => c.preliminary);
  assert(mas);
  assert(preliminary.length >= 3);
  checkNewGuidance([], [mas]);
  checkNewGuidance([], preliminary);
  const item = preliminary.find(c => c.publisher === "Action for AIDS Singapore");
  const followup = {...item, published:"2026-12-31", source:"https://afa.org.sg/2026-12-31-media-statement/"};
  checkNewGuidance([item], [item, followup]);
  assert.throws(() => checkNewGuidance([], [{...item, incident:"SG-0082"}]), /Separate/);
  assert.throws(() => checkNewGuidance([], [{...item, source:"https://afa.org.sg.example.com/fake"}]), /source/);
  assert.throws(() => checkNewGuidance([], [{...item, reviewed:item.until}]), /dates/);
  assert.throws(() => checkNewGuidance([], [{...item, source:followup.source}]), /cited statement/);
  assert.throws(() => checkNewGuidance([item], [item, item]), /Duplicate/);
  assert.throws(() => checkNewGuidance([mas], []), /Preserve/);
  assert.throws(() => checkNewGuidance([mas], [mas, mas]), /Duplicate/);
  assert.throws(() => checkGuidance({...mas, source: mas.source + "?destination=example.com"}));
  assert.throws(() => checkGuidance({...mas, publisher: "Some website"}));
  assert.match(guidanceList("2026-12-31", undefined, "LearningHub"), /Preliminary reports/);
  assert.doesNotMatch(guidanceList("2026-12-31", undefined, "LearningHub"), /Maybank/);
});

test("Zaobao Singapore preliminary notices require the dated original report", () => {
  const card = {...cards.find(c => c.preliminary), publisher:"Lianhe Zaobao",
    source:"https://www.zaobao.com.sg/news/singapore/story20270101-10235502",
    published:"2027-01-01", reviewed:"2027-01-02", until:"2027-01-09"};
  checkNewGuidance([], [card]);
  assert.throws(() => checkNewGuidance([], [{...card,published:"2026-12-31"}]), /cited report/);
  for (const source of [card.source+"?x=1",card.source.replace(".sg/",".sg.example/"),
                        card.source.replace("/news/", "/en/news/")])
    assert.throws(() => checkGuidance({...card,source}), /source/);
  assert.throws(() => checkGuidance({...card,preliminary:undefined}), /source/);
});

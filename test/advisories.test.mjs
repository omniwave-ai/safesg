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
test("Standalone authority advisories can ship while preliminary stories need review", () => {
  const mas = cards.find(c => c.publisher === "MAS and CSA");
  const preliminary = cards.filter(c => c.preliminary);
  assert(mas);
  assert(preliminary.length >= 3);
  checkNewGuidance([], [mas]);
  assert.throws(() => checkNewGuidance([], preliminary), /approval/);
  assert.throws(() => checkNewGuidance([mas], []), /Preserve/);
  assert.throws(() => checkNewGuidance([mas], [mas, mas]), /Duplicate/);
  assert.throws(() => checkGuidance({...mas, source: mas.source + "?destination=example.com"}));
  assert.throws(() => checkGuidance({...mas, publisher: "Some website"}));
  assert.match(guidanceList("2026-12-31", undefined, "LearningHub"), /Preliminary reports/);
  assert.doesNotMatch(guidanceList("2026-12-31", undefined, "LearningHub"), /Maybank/);
});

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

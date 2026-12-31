import assert from "node:assert/strict";
import test from "node:test";
import { records } from "../scripts/load.mjs";
import {
  recentEvents,
  discoveryPosition,
  tickerMarkup,
} from "../src/ticker.js";
import { timelineRow } from "../src/catalogue.js";

const examples = ["0083", "0081", "0082", "0084", "0049"].map((id) =>
  records.find((r) => r.id === "SG-" + id),
);
test("The three-date strip includes new reports and real follow-ups once in both readers", () => {
  const events = recentEvents(examples, "2026-12-30");
  assert.deepEqual(
    events.map((e) => e.id),
    examples.map((r) => r.id),
  );
  assert.deepEqual(
    events.map((e) => e.type),
    ["Report", "Report", "Report", "Report", "Update"],
  );
  assert.deepEqual(
    events,
    recentEvents(examples.map(timelineRow).reverse(), "2026-12-30"),
  );
  assert.equal(discoveryPosition(examples, "2026-12-30"), 4);
  assert.equal(discoveryPosition(examples, "2026-12-31"), 3);
  assert.deepEqual(recentEvents(examples, "2026-12-31"), events.slice(0, 3));
  assert.deepEqual(recentEvents(examples, "2027-01-01"), []);
  assert.equal(tickerMarkup([], true), "");
  assert.doesNotMatch(
    tickerMarkup(events.slice(0, 1), true),
    /button|rotation/,
  );
  assert.match(tickerMarkup(events, true), /href="\/incidents\/SG-0083"/);
  assert.match(tickerMarkup(events, false), /href="#SG-0083"/);
});
test("Review, planned mail, edits and future dates cannot refresh an old report", () => {
  const old = {
    ...examples[0],
    disclosed: "2026-12-01",
    notified: "2026-12-31",
    updates: [],
    revisions: [{ date: "2026-12-31" }],
  };
  const future = { ...examples[1], disclosed: "2027-01-01" };
  assert.deepEqual(recentEvents([old, future], "2026-12-31"), []);
  const regulatory = {
    published: "2026-12-30",
    outcome: "Decision",
    publication_url: "https://example.com/decision",
  };
  assert.deepEqual(
    recentEvents(
      [
        { ...old, regulatory },
        { ...old, id: "SG-9000", regulatory },
      ],
      "2026-12-31",
    ).map((e) => e.type),
    ["PDPC"],
  );
});
test("Only current, published and sourced advisories can supersede a duplicate", () => {
  const c = {
    published: "2026-12-29",
    reviewed: "2026-12-29",
    until: "2026-12-30",
    headline: "Check the notice",
    audience: "Readers",
    source: "https://example.com/notice",
    incident: examples[0].id,
  };
  assert.deepEqual(
    recentEvents([examples[0]], "2026-12-30", [c, c]).map((e) => e.type),
    ["Advisory"],
  );
  for (const patch of [
    { until: "2026-12-29" },
    { reviewed: "2026-12-31" },
    { published: "2026-12-31" },
    { source: "" },
    { published: "2026-12-27" },
  ])
    assert.deepEqual(
      recentEvents([examples[0]], "2026-12-30", [{ ...c, ...patch }]).map(
        (e) => e.type,
      ),
      ["Report"],
    );
});

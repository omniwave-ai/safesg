import assert from "node:assert/strict";
import test from "node:test";
import { records } from "../scripts/load.mjs";
import {
  recentEvents,
  discoveryPosition,
  tickerMarkup,
} from "../src/ticker.js";
import { timelineRow } from "../src/catalogue.js";

const examples = ["0083", "0081", "0082", "0084", "0049"].map((id) => {
  const row = records.find((r) => r.id === "SG-" + id);
  return {...row, updates: row.updates.filter(u=>u.date <= "2026-12-30")};
});
const reports = (rows, day) => recentEvents(rows, day, []);
test("The three-date strip includes new reports and real follow-ups once in both readers", () => {
  const events = reports(examples, "2026-12-30");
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
    reports(examples.map(timelineRow).reverse(), "2026-12-30"),
  );
  assert.equal(discoveryPosition(examples, "2026-12-30"), 4);
  assert.equal(discoveryPosition(examples, "2026-12-31"), 3);
  assert.deepEqual(reports(examples, "2026-12-31"), events.slice(0, 3));
  assert.deepEqual(reports(examples, "2027-01-01"), []);
  assert.equal(tickerMarkup([], true), "");
  for (const hosted of [true, false]) {
    const markup = tickerMarkup(events, hosted);
    assert.doesNotMatch(markup, /<button|<small|ticker-controls|rotation|1 \/ \d/);
    assert.equal(markup.match(/<a /g).length, events.length);
  }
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
  assert.deepEqual(reports([old, future], "2026-12-31"), []);
  const regulatory = {
    published: "2026-12-30",
    outcome: "Decision",
    publication_url: "https://example.com/decision",
  };
  assert.deepEqual(
    reports(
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

test("Confirmed reports, corrections, official advice and preliminary news use their own dates", () => {
  const feed = recentEvents(records, "2026-12-31");
  const pools = feed.filter(e => e.id === "SG-0082" && e.type === "Update" && e.day === "2026-12-31");
  assert.equal(pools.length, 1);
  assert.match(pools[0].title, /SMS.*without links/);
  assert.equal(feed[0].day, "2026-12-31");
  assert(feed.every((e,i) => !i || feed[i-1].stamp >= e.stamp));
  assert(feed.some(e => e.type === "Report" && e.id === "SG-0085"));
  assert(feed.some(e => e.type === "Update" && e.id === "SG-0057" && /246,000/.test(e.title)));
  for (const name of ["NTUC Health", "NTUC LearningHub", "Action for AIDS Singapore", "Maybank"]) {
    const e = feed.find(e => e.title.startsWith(name));
    assert.equal(e.type, name === "Maybank" ? "Advisory" : "Preliminary");
    assert.equal(e.id, null);
    assert(tickerMarkup([e], true).includes(e.source));
  }
  assert(!recentEvents(records, "2027-01-01").some(e => e.day === "2026-12-29"));
  assert(!recentEvents(records, "2027-01-03").some(e => e.id === "SG-0082" && e.day === "2026-12-31"));
});

test("Same-day agency advice, customer updates and preliminary follow-ups coexist", () => {
  const day = "2026-12-31";
  const base = { published:day, reviewed:day, until:"2027-01-07", incident:null, headline:"Notice" };
  const guidance = [
    {...base, audience:"CSA", source:"https://example.org/alert"},
    {...base, audience:"Service", source:"https://example.org/update", preliminary:true},
  ];
  const feed = recentEvents(records.filter(r => r.id === "SG-0082"), day, guidance);
  assert.deepEqual(feed.filter(e => e.day === day).map(e => e.type), ["Advisory","Update","Preliminary"]);
  assert.equal(feed.find(e => e.type === "Update").id, "SG-0082");
  assert.equal(feed.filter(e => !e.id).length, 2);
});

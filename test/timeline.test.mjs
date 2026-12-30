import test from "node:test";
import assert from "node:assert/strict";
import { story } from "../src/heading.js";
import { chronology } from "../src/incident-context.js";
import { timelineChart } from "../src/timeline-chart.js";
import { records, release } from "../scripts/load.mjs";
import { select, yearlyCoverage, dayOf, buckets } from "../src/model.js";

test("PDPC chart labels count incidents even when one decision covers several", () => {
  const html = timelineChart(
    [{ from: "2024-02-22", to: "2024-02-22", primary: 0, n: 2 }],
    { through: "2024-02-22", mode: "pdpc", period: 7 },
  );
  assert.match(
    html,
    /aria-label="22 Feb 2024, 0 incidents linked to undertakings, 2 incidents linked to decisions"/,
  );
  assert.doesNotMatch(html, /2 decisions/);
});
test("All incidents uses disclosure first and counts each ID once", () => {
  const filter = { mode: "listed" };
  const list = select(records, release.through, filter);
  assert.equal(list.length, records.length);
  assert.equal(new Set(list.map((r) => r.id)).size, records.length);
  for (const r of list)
    assert.equal(
      dayOf(r, "listed"),
      r.disclosed?.slice(0, 10) || r.regulatory.published,
    );
  const bars = buckets(list, release.through, "listed", 0);
  assert.equal(
    bars.reduce((n, b) => n + b.primary, 0),
    records.filter((r) => r.disclosed).length,
  );
  assert.equal(
    bars.reduce((n, b) => n + b.n - b.primary, 0),
    records.filter((r) => !r.disclosed).length,
  );
  const sample = [
    {
      ...records[0],
      id: "a",
      disclosed: "2020-01-01T20:45:00+08:00",
      regulatory: { published: "2025-03-15" },
    },
    {
      ...records[0],
      id: "b",
      disclosed: null,
      regulatory: { published: "2025-03-15" },
    },
    { ...records[0], id: "c", disclosed: null, regulatory: null },
  ];
  const dated = (mode, period) =>
    select(sample, "2025-03-15", { mode, period }).map((r) => r.id);
  assert.deepEqual(dated("listed", 0), ["b", "a"]);
  assert.deepEqual(dated("listed", 7), ["b"]);
  assert.deepEqual(dated("pdpc", 7), ["a", "b"]);
  assert.deepEqual(dated("news", 0), ["a"]);
});
test("Only explicitly dated occurrences enter the incident timeline", () => {
  const items = select(records, release.through, {
    mode: "occurred",
    period: 0,
  });
  const days = items.map((r) => dayOf(r, "occurred"));
  assert.deepEqual(days, days.slice().sort().reverse());
  assert(items.every((r) => r.occurred));
  assert.equal(
    items.length,
    records.filter(
      (r) => r.occurred && r.occurred.slice(0, 10) <= release.through,
    ).length,
  );
  assert.equal(
    buckets(items, release.through, "occurred", 0).reduce((n, x) => n + x.n, 0),
    items.length,
  );
  assert.equal(
    dayOf(
      { disclosed: "2022-01-01", regulatory: { published: "2025-10-10" } },
      "occurred",
    ),
    undefined,
  );
});
test("Yearly disclosure coverage uses the PDPC cohort, even across years", () => {
  const rows = [
    {
      occurred: "2019-03-01",
      disclosed: "2020-01-10T09:00:00+08:00",
      regulatory: { published: "2021-02-01" },
    },
    { regulatory: { published: "2021-02-01" } },
    { disclosed: "2024-01-01", regulatory: { published: "2022-04-01" } },
  ];
  assert.deepEqual(yearlyCoverage(rows, "2021-12-31"), [
    { year: "2021", occurred: 0, news: 0, pdpc: 2, dated: 1 },
    { year: "2020", occurred: 0, news: 1, pdpc: 0, dated: 0 },
    { year: "2019", occurred: 1, news: 0, pdpc: 0, dated: 0 },
  ]);
  if (release.version !== "2026-12-14.15") return;
  const period = yearlyCoverage(records, release.through).filter(
    (r) => r.year >= "2019" && r.year <= "2025",
  );
  assert.deepEqual(
    ["occurred", "news", "pdpc", "dated"].map((k) =>
      period.reduce((n, x) => n + x[k], 0),
    ),
    [29, 68, 258, 51],
  );
});

test("A dated follow-up can establish an earlier warning for only one of two incidents", () => {
  const get = (id) => records.find((row) => row.id === id);
  const october = get("SG-5147");
  const june = get("SG-6147");
  assert.equal(
    october.regulatory.publication_url,
    june.regulatory.publication_url,
  );
  assert.equal(dayOf(october, "listed"), "2022-10-11");
  assert.equal(dayOf(june, "listed"), "2023-06-22");
  assert.equal(dayOf(june, "pdpc"), "2024-08-28");
  assert.notEqual(october.citations.disclosed, june.citations.disclosed);
  const notice = june.sources.find((s) => s.url === june.citations.disclosed);
  assert.equal(notice.published, "2023-06-23");
});

test("Timeline shows dates only while the case chronology preserves disclosure times", () => {
  for (const record of records) {
    const day = dayOf(record, "listed");
    for (const sort of ["newest", "oldest", "largest"]) {
      const html = story(record, { sort, library: {} });
      const date = html.match(/<time datetime="([^"]+)">([\s\S]*?)<\/time>/);
      assert.equal(date[1], day, record.id);
      assert.doesNotMatch(date[2], /SGT|\d+:\d+|<small><\/small>/, record.id);
      if (sort === "largest") assert.ok(date[2].includes(day.slice(0, 4)), record.id);
    }
    if (record.disclosed?.includes("T")) {
      const when = record.disclosed;
      assert.doesNotMatch(story(record, { mode: "news", library: {} }), /SGT/);
      const detail = chronology(record, () => "");
      assert.ok(detail.includes(`<time datetime="${when}">${when.slice(11, 16)} SGT</time>`), record.id);
    }
  }
});

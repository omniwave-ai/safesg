import test from "node:test";
import assert from "node:assert/strict";
import { records } from "../scripts/load.mjs";
import { timelineRow } from "../src/catalogue.js";
import { highlights } from "../src/reading.js";
import { heading, incidentPath, story } from "../src/heading.js";
import { prepareHarm } from "../scripts/harm-scores.mjs";
import { harmCoverage, harmLabel, timelineScore } from "../src/harm-label.js";
import { canonicalIncident, origin } from "../src/pages.js";

prepareHarm(records);

test("A new publication about an old case cannot restart the five-day window", () => {
  const base = records[0];
  const dates = ["2026-12-15", "2026-12-16", "2026-12-20", "2026-12-21", null];
  const examples = dates.map((disclosed, i) => ({
    ...base,
    disclosed,
    id: "SG-700" + i,
    regulatory: { published: "2026-12-20" },
    updates: [{ date: "2026-12-20" }],
  }));
  const active = highlights(examples, "2026-12-20");
  assert.deepEqual(
    active.map((x) => x.record.id),
    ["SG-7002", "SG-7001"],
  );
  assert(!heading(examples, "", [], false, {}).includes('class="followups"'));
});
test("First paint, compact timeline and full records show the same harm score and permanent destinations", () => {
  for (const record of records) {
    const row = timelineRow(record);
    assert.equal(
      new URL(incidentPath(record), origin).href,
      canonicalIncident(record),
    );
    assert.equal(harmLabel(row), harmLabel(record));
    const score = timelineScore(record);
    const complete = ["all", "single"].includes(harmCoverage(record));
    assert.equal(score, complete ? harmLabel(record) : "");
    const item = story(row, { library: {} });
    assert.equal(item.includes("Harm score · "), complete);
    if (complete) assert(item.includes("Harm score · " + score));
    if (!record.disclosed) continue;
    const render = (r) =>
      heading(
        [r],
        "",
        highlights([r], r.disclosed.slice(0, 10)),
        false,
        {},
        true,
      );
    const html = render(row);
    assert.equal(html, render(record));
    assert(html.includes('href="' + incidentPath(record) + '"'));
    assert.equal(html.includes("<span>Harm score</span>"), complete);
    if (complete) assert(html.includes("<span>Harm score</span> " + score));
    assert.equal(html.includes(" · Reported"), record.status === "Reported");
    assert.doesNotMatch(
      html,
      /by group|of \d+ groups|recent-summary|Insufficient information/,
    );
  }
});
test("Insufficient information never becomes zero or a low rating", () => {
  const r = {
    ...records[0],
    id: "SG-999999",
    disclosed: "2026-12-19",
    title: "A & B <report>",
    organisation: "A <company>",
    profile: { severity: "Unassessed" },
  };
  const html = heading([r], "", highlights([r], "2026-12-19"), false, {}, true);
  assert.match(html, /A &lt;company&gt;/);
  assert.match(html, /A &amp; B &lt;report&gt;/);
  assert.doesNotMatch(html, /recent-rating|Insufficient information/);
  assert.doesNotMatch(html, /0\/100|>Low</);
});

import test from "node:test";
import assert from "node:assert/strict";
import { records } from "../scripts/load.mjs";
import { timelineRow } from "../src/catalogue.js";
import { highlights } from "../src/reading.js";
import { heading, incidentPath, story } from "../src/heading.js";
import { prepareHarm } from "../scripts/harm-scores.mjs";
import {
  harmCoverage,
  harmLabel,
  harmGroups,
  timelineScore,
} from "../src/harm-label.js";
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
    const sorted = harmGroups(record).sort((a, b) => a.score - b.score);
    const lo = sorted[0]?.band,
      hi = sorted.at(-1)?.band;
    assert.equal(
      score,
      !complete ? "" : lo === hi ? lo : lo + " to " + hi.toLowerCase(),
    );
    assert.doesNotMatch(score, /\d/);
    const item = story(row, { library: {} });
    assert.equal(item, story(record, { library: {} }));
    assert.equal(item.includes("Potential harm · "), complete);
    if (complete) assert(item.includes("Potential harm · " + score));
    assert.equal(
      item.includes('class="uncertain"'),
      record.status === "Reported",
    );
    assert.doesNotMatch(
      item,
      /Not rated|Potential harm · Unknown|class="report-label"/,
    );
    assert.doesNotMatch(
      heading([row], "", [{ record: row }]),
      /class="followups"/,
    );
  }
});
test("An unrated row escapes its headline and never invents a score", () => {
  const r = { ...records[0], id: "SG-999999", title: "A & B <report>" };
  const html = story(r, {});
  assert.match(html, /A &amp; B &lt;report&gt;/);
  assert.doesNotMatch(html, /Potential harm|0\/100|>Low</);
});
test("Reported items say what remains uncertain and retire wording on revision", () => {
  const r = timelineRow(records.find((r) => r.id === "SG-0066"));
  assert.match(story(r, {}), /Singapore impact unclear/);
  const next = {
    ...r,
    title: "Another report",
    summary: "Evidence <pending> for the affected service.",
  };
  assert.match(story(next, {}), /Evidence &lt;pending&gt;/);
  assert.doesNotMatch(story(next, {}), /Singapore impact unclear/);
});

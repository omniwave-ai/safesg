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
    const partial = harmCoverage(record) === "partial";
    assert.equal(item.includes("Potential harm · "), complete||partial);
    if(partial)assert(item.includes("Potential harm · Partly assessed"));
    if (complete) assert(item.includes("Potential harm · " + score));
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
    assert.equal(html.includes('class="recent-rating"'), complete||partial);
    if(partial)assert(html.includes("Partly assessed"));
    if (complete) assert(html.includes("<span>Potential harm</span> " + score));
    assert(
      html.includes(`data-status="${record.status}">${record.status}</span>`),
    );
    assert.match(html, /<time datetime="[^"]+">[^<]+<\/time>/);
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

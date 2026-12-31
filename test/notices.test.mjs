import assert from "node:assert/strict";
import test from "node:test";
import { records, release, health } from "../scripts/load.mjs";
import { scannerFooter, scanStatus } from "../src/scanner.js";
import { healthHTML } from "../src/insights.js";
import { validateNotices } from "../scripts/notices.mjs";
import { guidance, noticesPage, noticeData, reviews } from "../src/notices.js";
import {
  orderRows,
  activity,
  highlights,
  brand,
  caption,
} from "../src/reading.js";
import { select, timingCSV, searchRecords } from "../src/model.js";
import { singaporeDay } from "../src/advisories.js";
import { claims } from "../src/claims.js";
import icons from "../src/brands.json" with { type: "json" };
const row = (id) => records.find((r) => r.id === "SG-" + id);
const news = select(records, release.through, { mode: "news", period: 28 });
test("Timeline captions preserve units, uncertainty and revised headlines", () => {
  assert.match(caption(row("0001")), /47,820 parking sessions/);
  assert.match(caption(row("0051")), /may have been exposed/);
  assert.match(caption(row("0052")), /Singapore shoppers/);
  const display = (r) => highlights([r], r.disclosed.slice(0, 10))[0].text;
  assert.match(display(row("0051")), /may have been exposed/);
  assert(searchRecords(caption(row("0052")))(row("0052")));
  assert(searchRecords(display(row("0051")))(row("0051")));
  const revision = {
    ...row("0052"),
    title: "Beyond The Vines says it has more information",
  };
  assert.equal(caption(revision), revision.title);
  assert.equal(display(revision), revision.title);
});
test("Home ordering keeps the disclosure axis intact and respects people counts", () => {
  const orig = news.map((r) => r.id);
  const ranked = orderRows(news, "news", "largest");
  let prev = Infinity;
  for (const r of ranked) {
    const n = r.profile.scale.people ?? -1;
    assert(n <= prev);
    prev = n;
  }
  assert.deepEqual(
    news.map((r) => r.id),
    orig,
  );
  assert.equal(activity(row("0004"), "news"), "2026-12-15");
  assert.equal(row("0004").disclosed, "2026-12-10");
  const pairs = orderRows([row("0001"), row("0004")], "news", "updated");
  assert.equal(pairs[0].id, "SG-0001");
  assert.equal(orderRows(pairs, "news", "largest")[0].id, "SG-0004");
  assert.equal(orderRows(pairs, "news", "oldest")[0].id, "SG-0004");
  assert.equal(orderRows(pairs, "news", "newest")[0].id, "SG-0001");
  assert.deepEqual(
    highlights([row("0003"), row("0004")], "2026-12-15").map(
      (x) => x.record.id,
    ),
    ["SG-0003"],
  );
});
test("A review cannot imply a notification, reference another incident or cite an unreviewed date", () => {
  for (const bad of [
    { stage: "Direct notice" },
    { sources: [row("0004").sources[0].url] },
    { reviewed: "2026-02-30" },
    { reviewed: "2026-12-13" },
    { action: "<b>Not trusted</b>" },
  ])
    assert.throws(() =>
      validateNotices(
        records,
        { "SG-0001": { ...reviews["SG-0001"], ...bad } },
        release,
      ),
    );
  const mbs = row("2026");
  assert.equal(mbs.notified, null);
  assert(
    claims(mbs)
      .find((x) => x.key === "notified_pdpc")
      .url.includes("mddi.gov.sg"),
  );
  assert(timingCSV([mbs]).includes(mbs.citations.notified_pdpc));
  assert.equal(row("0010").notified, "2026-12-07");
});
test("Notice export covers all IDs, distinguishes unknowns, offers conditional steps", () => {
  const data = noticeData(records);
  assert.deepEqual(
    data.map((r) => r.id),
    records.map((r) => r.id),
  );
  for (const d of data) {
    assert.equal(!!d.notified, !!d.notice_source);
    assert(d.precautions.length > 0);
  }
  assert.match(guidance(row("5144")).join(" "), /Loss of access alone/);
  assert.doesNotMatch(guidance(row("5144")).join(" "), /password|bank/);
  assert.match(guidance(row("0003")).join(" "), /two-factor/);
  assert.match(guidance(row("0001")).join(" "), /vehicle number/);
  assert.match(guidance(row("0009")).join(" "), /your bank/);
  if (release.version === "2026-12-14.15") {
    assert.equal(data.filter((d) => d.review).length, 15);
    assert.equal(data.filter((d) => d.notified).length, 15);
    assert(news.every((r) => reviews[r.id]));
    assert.match(noticesPage(records, release.through), /5 \/ 11/);
  }
});
test("Offline marks only match a known organisation and never request remote media", () => {
  for (const [name, v] of Object.entries(icons)) {
    assert(records.some((r) => r.organisation === name));
    assert.equal(new URL(v.source).protocol, "https:");
    assert.match(
      v.icon,
      /^data:image\/(png|x-icon|jpeg|webp);base64,[a-zA-Z0-9+\/=]+$/,
    );
    assert.match(brand({ organisation: name }), /img width/);
  }
  assert.equal(brand({ organisation: "<script>" }), "");
  assert.doesNotMatch(brand({ organisation: "constructor" }), /img/);
});
test("Scan age uses two intervals from completion, independent of site reachability", () => {
  const t = Date.parse(health.completed);
  const ok = {
    ...health,
    interval_hours: 2,
    cycle_ok: true,
    checks: [{ ...health.checks[0], ok: true, checked: health.completed }],
  };
  assert.equal(scanStatus(ok, t + 4 * 3600000).older, false);
  assert.equal(scanStatus(ok, t + 4 * 3600000 + 1).older, true);
  assert.match(scannerFooter(ok), /1 of 1 source checks passed/);
  assert.doesNotMatch(scannerFooter(ok), /scan-issue/);
  assert.equal(
    scanStatus({ ...ok, interval_hours: 1 }, t + 7200001).older,
    true,
  );
  const restricted = { ...ok, cycle_ok: false };
  assert.equal(scanStatus(restricted).incomplete, true);
  assert.equal(scanStatus(restricted).sourceGaps, false);
  assert.match(scannerFooter(restricted), /Sources ↗/);
  assert.doesNotMatch(
    scannerFooter(restricted),
    /scan-issue|Incomplete scan|checks passed|sources unavailable/,
  );
  assert.match(healthHTML(restricted), /verification checks need follow-up/);
  assert.match(healthHTML(restricted), /individual article is unavailable/);
  for (const row of [
    { ok: false, checked: ok.completed },
    { ok: false, checked: null },
  ]) {
    const failed = {
      ...restricted,
      checks: [...ok.checks, { ...health.checks[1], ...row }],
    };
    assert.equal(scanStatus(failed).sourceGaps, true);
    assert.match(scannerFooter(failed), /Some sources unavailable/);
    assert.match(scannerFooter(failed), /scan-issue/);
    assert.doesNotMatch(scannerFooter(failed), /checks passed/);
    assert.match(healthHTML(failed), /Some sources could not be checked/);
    assert.match(healthHTML(failed), row.checked ? /Failed/ : /Missed/);
    assert.equal(scanStatus(failed, t + 4 * 3600000 + 1).older, true);
  }
});
test("An absent scan time never implies success", () => {
  for (const snapshot of [
    null,
    { ...health, completed: null },
    { ...health, completed: "invalid" },
  ]) {
    assert.match(scannerFooter(snapshot), /Scan time unavailable/);
    assert.doesNotMatch(
      scannerFooter(snapshot),
      /Invalid Date|data-deadline|checks passed/,
    );
  }
});

test("Only first disclosures appear over three Singapore dates across midnight and year-end", () => {
  const rec = (id, disclosed, changes = [], published) => ({
    id,
    organisation: "Company",
    title: "Company disclosure",
    disclosed,
    updates: changes.map((date) => ({
      date,
      text: "Company issued a correction. More details.",
    })),
    regulatory: published ? { published } : null,
  });
  const records = [
    rec("old", "2026-12-27", ["2027-01-01"], "2027-01-01"),
    rec("first", "2026-12-30"),
    rec("filing", null, [], "2026-12-29"),
    rec(
      "both",
      "2026-12-30",
      ["2026-12-31", "2026-12-30", "2027-01-02"],
      "2026-12-30",
    ),
    rec("early", "2027-01-01T08:31:00+08:00"),
    rec("late", "2027-01-01T11:21:00+08:00"),
    rec("future", "2027-01-02"),
  ];
  const at = Date.parse("2027-01-01T16:00:00Z");
  const list = highlights(records, singaporeDay(at - 1));
  assert.deepEqual(
    list.map((x) => x.record.id),
    ["late", "early", "both", "first"],
  );
  assert.equal(list[2].text, "Company disclosure");
  assert.equal(list[2].date, "2026-12-30");
  assert.deepEqual(
    highlights(records, singaporeDay(at)).map((x) => x.record.id),
    ["future", "late", "early"],
  );
  assert.deepEqual(highlights(records, "2027-01-07"), []);
});

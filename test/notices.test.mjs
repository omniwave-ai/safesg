import assert from "node:assert/strict";
import test from "node:test";
import { records, release, health } from "../scripts/load.mjs";
import { scannerFooter, scanStatus, scanWarning } from "../src/scanner.js";
import { validateNotices } from "../scripts/notices.mjs";
import { guidance, noticesPage, noticeData, reviews } from "../src/notices.js";
import { orderRows, activity, highlights, brand } from "../src/reading.js";
import { select, timingCSV } from "../src/model.js";
import { claims } from "../src/claims.js";
import icons from "../src/brands.json" with { type: "json" };
const row = (id) => records.find((r) => r.id === "SG-" + id);
const news = select(records, release.through, { mode: "news", period: 28 });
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
  assert.equal(pairs[0].id, "SG-0004");
  assert.equal(orderRows(pairs, "news", "largest")[0].id, "SG-0004");
  assert.equal(orderRows(pairs, "news", "oldest")[0].id, "SG-0004");
  assert.equal(orderRows(pairs, "news", "newest")[0].id, "SG-0001");
  assert.deepEqual(
    highlights(records, "2026-12-14")
      .slice(0, 2)
      .map((x) => x.record.id),
    ["SG-0003", "SG-0004"],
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
  if (release.version === "2026-12-14.14") {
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
    cycle_ok: true,
    checks: [{ ok: true, checked: health.completed }],
  };
  assert.equal(scanStatus(ok, t + 8 * 3600000).older, false);
  assert.equal(scanStatus(ok, t + 8 * 3600000 + 1).older, true);
  assert.match(scannerFooter(ok), /1 of 1 checks passed/);
  assert.doesNotMatch(scanWarning(ok), /scan-issue/);
  assert.equal(
    scanStatus({ ...ok, interval_hours: 1 }, t + 7200001).older,
    true,
  );
  assert.equal(scanStatus({ ...ok, cycle_ok: false }).incomplete, true);
  for (const row of [
    { ok: false, checked: ok.completed },
    { ok: false, checked: null },
  ]) {
    const failed = { ...ok, checks: [...ok.checks, row] };
    assert.match(scannerFooter(failed), /Incomplete scan/);
    assert.match(scanWarning(failed), /scan-issue/);
    assert.doesNotMatch(scannerFooter(failed), /checks passed/);
    assert.equal(scanStatus(failed, t + 8 * 3600000 + 1).older, true);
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
    assert.match(scanWarning(snapshot), /Scan time unavailable/);
  }
});

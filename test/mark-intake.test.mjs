import test from "node:test";
import { markFor } from "../src/marks.js";
import assert from "node:assert/strict";
import { createCanvas } from "@napi-rs/canvas";
import { checkAdditions } from "../scripts/mark-intake.mjs";
import { needsMarkReview, pendingMarkRetry } from "../scripts/verify-marks.mjs";
const row = {
  id: "SG-9000",
  organisation: "Example Co",
  sector: "Retail",
  disclosed: "2026-12-28",
};
const day = "2026-12-30.1";
function logo(blank = false) {
  const canvas = createCanvas(64, 64),
    context = canvas.getContext("2d");
  if (!blank) context.fillRect(5, 5, 35, 35);
  return {
    status: "matched",
    page: "https://example.org/",
    source: "https://example.org/icon.png",
    reference: "https://directory.example/page",
    image: canvas.toBuffer("image/png").toString("base64"),
  };
}
test("New verified releases embed local artwork and keep evidence private on retry", async () => {
  const art = {},
    reviews = {},
    receipts = {};
  let calls = 0;
  const check = () =>
    checkAdditions([row], [row], day, art, reviews, receipts, () => {
      calls++;
      return logo();
    });
  await check();
  const first = JSON.stringify(art);
  await check();
  assert.equal(calls, 1);
  assert.equal(markFor(art, row.organisation, "SG-9998"), undefined);
  assert.equal(JSON.stringify(art), first);
  assert.match(art[row.organisation].icon, /^data:image\/png;base64,/);
  assert.equal(receipts[row.id].status, "matched");
  assert.ok(receipts[row.id].reference);
  assert.ok(!first.includes("directory.example"));
  assert.deepEqual(reviews, {});
});
test("Unverified, unavailable, blank and cross-site results stay on the worklist", async () => {
  for (const lookup of [
    () => ({ status: "unconfirmed-site" }),
    () => {
      throw new Error("timeout");
    },
    () => logo(true),
    () => ({ ...logo(), source: "https://publisher.example/mark.png" }),
    () => ({ ...logo(), image: "corrupt" }),
  ]) {
    const art = {},
      reviews = {},
      receipts = {};
    await checkAdditions([row], [row], day, art, reviews, receipts, lookup);
    assert.deepEqual(art, {});
    assert.equal(needsMarkReview(reviews[row.organisation], [row.id]), true);
    let retried = false;
    await checkAdditions([row], [row], day, art, reviews, receipts, () => {
      retried = true;
    });
    assert.equal(retried, false);
  }
});
test("Do not apply a modern logo to an older case, another company or a namesake", async () => {
  const before = { ...row, id: "SG-8999", disclosed: "2016-01-01" };
  const art = {},
    reviews = {},
    receipts = {};
  await checkAdditions(
    [before],
    [before],
    day,
    art,
    reviews,
    receipts,
    logoFixture,
  );
  assert.equal(receipts[before.id].status, "needs-historical-review");
  await checkAdditions(
    [before, row],
    [row],
    day,
    art,
    reviews,
    receipts,
    logoFixture,
  );
  assert.deepEqual(reviews[row.organisation].incidents, [before.id, row.id]);
  assert.deepEqual(art, {});
  const second = { ...row, id: "SG-9001", organisation: "A different company" };
  const sameSource = {};
  await checkAdditions(
    [row, second],
    [row, second],
    day,
    sameSource,
    {},
    receipts,
    logoFixture,
  );
  assert.ok(sameSource[row.organisation]);
  assert.equal(sameSource[second.organisation], undefined);
  function logoFixture() {
    return logo();
  }
});

test("A later verified edition can recover a pending first-party image", async () => {
  const notice = "https://example.org/news/statement";
  const r = {...row, sources: [{publisher: row.organisation, url: notice}]};
  const art = {}, reviews = {}, receipts = {};
  const next = "2026-12-31.1";
  await checkAdditions([r], [r], day, art, reviews, receipts,
    () => ({status: "lookup-unavailable", error: "TimeoutExpired"}));
  assert.equal(receipts[r.id].error, "TimeoutExpired");
  const retry = pendingMarkRetry([r], reviews, art, next);
  assert.equal(retry, r);
  assert.equal(pendingMarkRetry([r], reviews, art, "2028-01-01.1"), undefined);
  await checkAdditions([r], [retry], next, art, reviews, receipts, () => ({
    ...logo(), reference: notice, source: "https://example.org/icon.png?sfvrsn=a4fe0d94_1",
  }));
  assert.equal(art[r.organisation].incident, r.id);
  assert.equal(art[r.organisation].verifiedSite, true);
  assert.deepEqual(reviews, {});
  assert.equal(pendingMarkRetry([r], reviews, art, next), undefined);
});
test("An arbitrary same-site reference cannot establish a publisher match", async () => {
  const art = {}, reviews = {};
  await checkAdditions([row], [row], day, art, reviews, {},
    () => ({...logo(), reference:"https://example.org/unknown"}));
  assert.deepEqual(art,{});
  assert.ok(reviews[row.organisation].pending_since);
});

test("The SPF crest stays out of automatic intake and later retries", async () => {
  const spf = { ...row, organisation: "Singapore Police Force" };
  const art = {}, reviews = {}, receipts = {};
  let attempted = false;
  await checkAdditions([spf], [spf], day, art, reviews, receipts, () => {
    attempted = true;
    return logo();
  });
  assert.equal(attempted, false);
  assert.equal(receipts[spf.id].status, "restricted-artwork");
  assert.deepEqual(art, {});
  assert.equal(pendingMarkRetry([spf], reviews, art, "2026-12-31.1"), undefined);
});

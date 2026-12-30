import { test } from "node:test";
import assert from "node:assert/strict";
import { records } from "../scripts/load.mjs";
import { prepareHarm } from "../scripts/harm-scores.mjs";
import { readerPacket } from "../scripts/reader-review.mjs";
import { profileDetail } from "../src/impact-view.js";
import cards from "../src/disruption.json" with {type:"json"};

test("Only current, cited disruption findings appear beside personal harm", () => {
  prepareHarm(records);
  for (const r of records) {
    const html = profileDetail(r, url => url);
    const card = cards[r.id];
    assert.equal(html.includes('class="disruption-card"'), Boolean(card), r.id);
    if (r.status === "Confirmed" && r.profile.exposure === "Loss of access") assert.ok(card, r.id);
    if (!card) continue;
    assert.equal(r.profile.exposure, "Loss of access");
    assert.equal(card.evidence, readerPacket(r).evidence);
    assert.ok(r.sources.some(s => s.url === card.source));
    assert.ok(html.includes(card.outcome) && html.includes(card.recoveryStatus));
    assert.ok(html.split('class="recovery-heading"')[1].includes(card.recoverySource));
    if (card.recoveryScope) assert.ok(html.includes(card.recoveryScope));
    assert.ok(html.split('class="disruption-card"')[1].includes(card.source));
    if (readerPacket(r).groups.every(g => !g.band)) assert.ok(html.includes("Why personal harm is unrated"));
  }
});

import { currentService } from "../src/service-findings.js";
test("Require separate evidence and scope for a recovery finding", () => {
  const r = records.find(x => x.id === "SG-5282");
  const card = cards[r.id], reader = readerPacket(r);
  assert.notEqual(card.source,card.recoverySource);
  assert.ok(currentService(r,reader,card));
  for (const patch of [{recoveryScope:""}, {evidence:"old"}, {recoveryStatus:"Fixed"},
      {recoverySource:"unverified"}, {outcome:"Temporary interruption"}])
    assert.ok(!currentService(r,reader,{...card,...patch}));
});

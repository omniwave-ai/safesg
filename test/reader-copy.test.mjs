import test from "node:test";
import assert from "node:assert/strict";
import { records } from "../scripts/load.mjs";
import { readerSummary } from "../src/reading.js";
import {
  incidentIntro,
  audienceLine,
  remainingNotice,
} from "../src/reader-copy.js";
import notices from "../data/notices.json" with { type: "json" };

const get = (id) => records.find((r) => r.id === id);
const numbers = (s) => (s.match(/\b\d+(?:[.,]\d+)*%?/g) || []).sort();

test("Reader wording keeps the source numbers, dates and evidence links in every record", () => {
  for (const record of records) {
    const r = structuredClone(record);
    const saved = JSON.stringify(r);
    const before = readerSummary(r);
    const lead = incidentIntro(r);
    const who = notices[r.id]?.who;
    const overview = [audienceLine(r), lead, remainingNotice(r, who)].join(" ");
    assert(
      lead.length > 0 && !/<\/?(?:a|button|span|div|p)\b/.test(overview),
      r.id,
    );
    assert.deepEqual(numbers(lead), numbers(before), r.id);
    for (const n of numbers(who || ""))
      assert(numbers(overview).includes(n), r.id);
    assert.equal(JSON.stringify(r), saved, r.id);
    assert.deepEqual(
      lead.match(/https?:\/\/\S+/g),
      before.match(/https?:\/\/\S+/g),
      r.id,
    );
    if (r.status === "Reported" && lead !== before)
      assert.match(
        lead,
        /unclear|may|could not|possible|did not establish|had not|Whether/i,
        r.id,
      );
    if (/no evidence/i.test(before)) assert.match(lead, /no evidence/i, r.id);
  }
});

test("Numerical qualifications, units and alternatives survive copy edits", () => {
  assert.match(
    incidentIntro(get("SG-0031")),
    /147,110 people[\s\S]*about 1,935 NRIC numbers/,
  );
  assert.match(
    incidentIntro(get("SG-0048")),
    /could not confirm whether .*personal information/,
  );
  assert.match(incidentIntro(get("SG-0049")), /fewer than 20 customers/i);
  assert.match(
    incidentIntro(get("SG-0050")),
    /some people[\s\S]*in some cases, account numbers or masked card details/i,
  );
  assert.match(
    incidentIntro(get("SG-3189")),
    /nearly 5\.9 million customer records/i,
  );
  assert.match(
    incidentIntro(get("SG-0032")),
    /did not notify affected customers[\s\S]+no evidence/,
  );
  assert.match(
    incidentIntro(get("SG-5262")),
    /may have exposed details of about 330,000 users/,
  );
});

test("The broadband correction supersedes the exclusion and keeps both notification dates", () => {
  const mobile = get("SG-0049");
  assert.doesNotMatch(audienceLine(mobile), /broadband only were unaffected/);
  const notice = remainingNotice(mobile, notices[mobile.id].who);
  assert.match(notice, /18,450 broadband-only customers/);
  assert.match(notice, /planned to email affected broadband customers on 28 December/);
  assert.match(
    remainingNotice(mobile, notices[mobile.id].who),
    /emailed affected current and former mobile customers on 17 December/,
  );
  assert.equal(
    remainingNotice(get("SG-0050"), notices["SG-0050"].who),
    "Seedly emailed affected users on 18 December.",
  );
  assert.equal(remainingNotice(mobile, null), "");
  assert.equal(remainingNotice(mobile, "Different notice"), "Different notice");
  const changed = {
    ...mobile,
    summary: "The organisation has corrected the figure.",
  };
  assert.equal(incidentIntro(changed), changed.summary);
});

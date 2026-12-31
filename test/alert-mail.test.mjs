import { strict as assert } from "node:assert";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { incidentNotice, mailFor, origin } from "../src/alerts-mail.js";
const record = JSON.parse(readFileSync("data/incidents/SG-0057.json", "utf8"));
function format(row) {
  return mailFor(
    { email: "test@example.invalid", stop_token: "0".repeat(32), ...row },
    "sender@example.invalid",
  );
}
function notice(incident) {
  const { id, title, summary, day } = incidentNotice(incident);
  return format({ item: id, headline: title, summary, disclosed: day });
}
test("NHG review links and the published notice appear in both email formats", () => {
  const message = notice(record);
  for (const body of [message.html, message.text]) {
    assert(body.includes(record.updates.at(-1).source));
    assert(body.includes("246,000"));
    assert(body.includes("Healthier SG"));
    assert(!body.includes("How should we classify chronic disease codes"));
    assert(body.includes(origin + "/#contribute?id=SG-0057"));
    assert(body.includes(origin + "/incidents/SG-0057"));
    assert(body.includes(origin + "/alerts/unsubscribe?token="));
  }
  assert(message.html.includes("/mail/healthcare.png"));
  assert(message.text.includes("screening results"));
  assert.equal(
    message.headers["List-Unsubscribe-Post"],
    "List-Unsubscribe=One-Click",
  );
});
test("other incidents use their own evidence and context, including unknown counts", () => {
  const input = {
    ...record,
    id: "SG-9999",
    organisation: "Shop",
    title: "Shop & Co report",
    sector: "Retail",
    impact: null,
    summary: "Dr. Example received a letter. The shop has updated its records.",
    sources: [
      { url: "javascript:alert(0)", publisher: "Bogus" },
      { url: "https://example.invalid/?x=a&b=c", publisher: "Source & Co" },
    ],
  };
  const message = notice(input);
  assert.match(message.html, /Shop &amp; Co report/);
  assert.match(message.html, /Source &amp; Co/);
  assert.match(message.html, /how many people were affected/);
  assert.match(message.html, /mail\/retail\.png/);
  assert.match(message.text, /Dr\. Example received a letter\.\n\nThe shop/);
  assert.doesNotMatch(message.html, /NHG|chronic disease|javascript:/);
  const legacy = format({
    item: input.id,
    headline: input.title,
    summary: input.summary,
    disclosed: input.disclosed,
  });
  assert.match(legacy.text, /The shop has updated/);
});
test("welcome gives a route to all three participation pathways and no activation step", () => {
  const welcome = format({
    item: "welcome",
    summary: JSON.stringify([record]),
  });
  for (const path of ["/research", "/api", "/contribute"]) {
    for (const body of [welcome.html, welcome.text])
      assert(body.includes(origin + path));
  }
  assert.doesNotMatch(welcome.text, /confirm|24 hours/i);
  for (const part of [welcome.html, welcome.text]) {
    assert.ok(part.includes(origin + "/methodology"));
    assert.ok(part.includes("hello@01-digital.com"));
    assert.equal(part.split("Unsubscribe from breach alerts").length, 2);
  }
  assert.match(welcome.html, /mail\/envelope.png/);
});

test("Quarterly preview links to public stories without an active mailing token", async () => {
  const { quarterlyPreviewEmail } = await import("../scripts/quarterly-email.mjs");
  const html = quarterlyPreviewEmail();
  assert.ok(html.includes(origin + "/quarterly#january"));
  assert.ok(html.includes(origin + "/research"));
  assert.match(html, /95,364 people/);
  assert.match(html, /Unsubscribe from SafeSG Quarterly/);
  assert.doesNotMatch(html, /token=|Unsubscribe from breach alerts/);
});

test("New alerts use reviewed subjects and copy, without changing queued messages", async () => {
  const {editorial}=await import("../src/newsroom.js");
  for(const id of ["SG-0057","SG-0066","SG-0049","SG-0056"]){
    const r=JSON.parse(readFileSync("data/incidents/"+id+".json","utf8"));
    const e=editorial(r), msg=notice(r);
    assert.equal(msg.subject,e.headline);
    for (const text of [e.headline,e.deck,e.uncertainty,e.advice].filter(Boolean)){
      assert(msg.text.includes(text));
      assert(msg.html.includes(text.replaceAll("&","&amp;")));
    }
    assert.equal(notice({...r,title:"Revised evidence"}).subject.includes(e.headline),false);
  }
});

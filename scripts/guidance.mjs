import assert from "node:assert/strict";

// Standalone messages must link to the actual publication. Preliminary items
// use a dated, attributed source and never create confirmed incident records.
const official = [
  ["Cyber Security Agency of Singapore", /^https:\/\/www\.csa\.gov\.sg\/alerts-and-advisories\/(?:alerts|advisories)\/[a-z0-9-]+\/$/],
  ["MAS and CSA", /^https:\/\/www\.mas\.gov\.sg\/news\/media-releases\/\d{4}\/[a-z0-9-]+$/],
];
const preliminary = [
  ["Lianhe Zaobao", /^https:\/\/www\.zaobao\.com\.sg\/news\/singapore\/story(\d{8})-\d+$/],
  ["CNA", /^https:\/\/www\.channelnewsasia\.com\/singapore\/[a-z0-9-]+-\d+$/],
  ["The Straits Times", /^https:\/\/www\.straitstimes\.com\/singapore\/[a-z0-9-]+\/?$/],
  ["The Business Times", /^https:\/\/www\.businesstimes\.com\.sg\/(?:singapore|companies-markets)\/[a-z0-9-]+\/?$/],
  ["NTUC Health", /^https:\/\/assets\.ntuchealth\.sg\/nh\/[\w-]+\.pdf$/],
  ["Action for AIDS Singapore", /^https:\/\/afa\.org\.sg\/\d{4}-\d\d-\d\d-[a-z0-9-]+\/$/],
  ["AsiaOne", /^https:\/\/www\.asiaone\.com\/singapore\/[a-z0-9-]+$/],
];
export function checkGuidance(card) {
  const {source, publisher, incident} = card;
  for(const key of ["action","headline","audience","publisher","source"]) {
    const value=card[key];
    assert(typeof value==="string" && value.trim() && !/[<>\r\n]/.test(value) && value.length <= (key==="headline"?115:500), "Invalid guidance "+key);
  }
  assert(card.preliminary===undefined || (card.preliminary===true && incident===null),"Separate preliminary items from confirmed incidents");
  if(incident===null){
    const rules=card.preliminary?preliminary:official;
    assert(rules.some(([p,re])=>p===publisher && re.test(source)),"Unreviewed guidance source "+source);
  }else assert(/^SG-\d{4,}$/.test(incident));
}
export function checkNewGuidance(before,after) {
  assert.deepEqual(after.slice(0,before.length),before,"Preserve previously reviewed guidance");
  const added=after.slice(before.length);
  assert(added.length,"Missing new guidance");
  for (const card of added) {
    checkGuidance(card);
    if (card.preliminary) {
      assert(card.published && card.published <= card.reviewed && card.reviewed < card.until, "Check preliminary notice dates");
      if (card.publisher === "Lianhe Zaobao") {
        const day = card.source.match(/story(\d{8})-/)[1];
        assert.equal(day, card.published.replaceAll("-", ""), "Use the date of the cited report");
      }
      const dated = card.source.match(/^https:\/\/afa\.org\.sg\/(\d{4}-\d\d-\d\d)-/);
      if (dated) assert.equal(card.published, dated[1], "Use the date of the cited statement");
    }
    assert.equal(after.filter(c=>c.source===card.source && c.published===card.published).length,1,"Duplicate guidance");
  }
}

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { records, release, requests } from "../scripts/load.mjs";
import {
  starterTasks,
  correctionMatches,
  contributionPage,
  contributionData,
  contributionLink,
  evidenceText,
  evidenceTemplate,
  bindContribution,
} from "../src/contribute.js";
import { sectionPreview } from "../scripts/search.mjs";
import { aboutPage } from "../src/reference.js";
import { taskCount } from "../src/library.js";
import { workCSV, workTypes } from "../src/public-data.js";

const find = (id) => records.find((r) => r.id === id);
const pack = (page, params = {}) => {
  const qs = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v != null && v !== ""),
  );
  return "#" + page + (qs.size ? "?" + qs : "");
};

test("Five starter questions link to the correct public episodes and starting documents", () => {
  const html = contributionPage(records, requests, {}, pack);
  assert.deepEqual(
    starterTasks.map((t) => t.id),
    ["SG-0047", "SG-2027", "SG-3225", "SG-2029", "SG-3550"],
  );
  for (const row of starterTasks) {
    const r = find(row.id);
    const source = r.sources.find(
      (s) =>
        s.published === row.day &&
        s.publisher === row.publisher &&
        (row.id !== "SG-0047" || !s.url.endsWith(".pdf")),
    );
    assert(source, row.id);
    assert(html.includes('href="' + source.url.replaceAll("&", "&amp;") + '"'));
    assert(html.includes("#contribute?task=starter&amp;id=" + row.id));
    const selection = contributionData(records, {
      task: "starter",
      id: row.id,
    });
    assert.equal(selection.task, row);
    const active = contributionPage(
      records,
      requests,
      { task: "starter", id: row.id },
      pack,
    );
    assert(active.includes("#" + row.id + "?from=contribute&amp;task=starter"));
    assert.equal(
      contributionLink(r, { from: "contribute", task: "starter" }, pack),
      "#contribute?task=starter&id=" + r.id,
    );
  }
  assert.match(html, /247,185 pieces of personal data/);
  assert.match(html, /19 June 2024/);
  assert.match(html, /publicly/i);
  assert.match(html, /general inbox/);
  assert.match(html, /security channel/);
});

test("Filters survive the incident round trip and stay out of external destinations", () => {
  const r = find("SG-0033");
  const p = {
    from: "worklists",
    task: "disclosure",
    q: "private & search",
    page: "3",
    id: r.id,
  };
  const link = contributionLink(r, p, pack);
  assert.equal(
    link,
    "#contribute?q=private+%26+search&task=disclosure&page=3&id=" + r.id,
  );
  const html = contributionPage(records, requests, p, pack);
  assert(
    html.includes(
      "#worklists?q=private+%26+search&amp;task=disclosure&amp;page=3",
    ),
  );
  assert(
    html.includes(
      "#" +
        r.id +
        "?q=private+%26+search&amp;task=disclosure&amp;page=3&amp;from=worklists",
    ),
  );
  const direct = contributionLink(r, { from: "worklists" }, pack);
  assert.equal(direct, "#contribute?task=notice&id=" + r.id);
  const data = contributionData(records, p);
  const issue = new URL(data.issue),
    mail = new URL(data.email);
  assert.equal(issue.origin, "https://github.com");
  assert.equal(issue.pathname, "/omniwave-ai/safesg/issues/new");
  assert.deepEqual(
    [...issue.searchParams.keys()],
    ["template", "title", "record"],
  );
  assert.equal(issue.searchParams.get("record"), r.organisation + " · " + r.id);
  assert(issue.searchParams.get("title").includes(workTypes.disclosure.title));
  assert.equal(mail.protocol, "mailto:");
  assert.equal(mail.pathname, "hello@01-digital.com");
  assert.deepEqual([...mail.searchParams.keys()], ["subject", "body"]);
  assert.equal(mail.searchParams.get("subject"), "SafeSG evidence " + r.id);
  assert.ok(mail.searchParams.get("body").includes(workTypes.disclosure.guide));
  assert.doesNotMatch(mail.searchParams.get("body"), /private & search/);
  assert(!data.issue.includes("private"));
  assert(
    !evidenceText(evidenceTemplate(data, release.version)).includes(
      "private & search",
    ),
  );
});

test("Unknown parameters never populate an external field or opt into credit", () => {
  const malicious = {
    id: "bad%0d%0abcc=untrusted",
    task: "__proto__",
    credit: true,
    organisation: "untrusted",
    q: "untrusted",
    title: "untrusted",
  };
  for (const p of [
    malicious,
    { ...malicious, id: "SG-0047" },
    { ...malicious, id: "SG-0033", task: "starter" },
  ]) {
    const data = contributionData(records, p);
    assert.equal(data.task, undefined);
    assert.doesNotMatch(
      data.email + data.issue,
      /untrusted|credit|bcc|__proto__/i,
    );
    const t = evidenceTemplate(data, release.version);
    assert.equal(t.credit_requested, false);
    assert.equal(t.field, "");
    assert.doesNotMatch(JSON.stringify(t), /untrusted/);
  }
  const form = readFileSync(".github/ISSUE_TEMPLATE/evidence.yml", "utf8");
  assert.match(form, /id: record/);
  assert.match(form, /id: privacy[\s\S]*required: true/);
  assert.doesNotMatch(form.split("id: credit")[1], /required: true/);
});

test("The local correction download carries the public task and no query", () => {
  const controls = { "#suggest": {}, "#copy-note": {}, "#copy-result": {} };
  let file, data;
  bindContribution(
    { querySelector: (k) => controls[k] },
    records,
    release.version,
    { task: "geography", id: "SG-0004", q: "private query" },
    (filename, body) => {
      file = filename;
      data = JSON.parse(body);
    },
  );
  controls["#suggest"].onclick();
  assert.equal(file, "SG-0004-correction.json");
  assert.equal(data.field, "geography");
  assert.equal(data.edition, release.version);
  assert.equal(data.question, workTypes.geography.guide);
  assert.equal(data.public_source_url, "");
  assert.equal(data.credit_requested, false);
  assert.doesNotMatch(JSON.stringify(data), /private query/);
});

test("Task counts and CSV preserve non-person units, qualifiers and unknowns", () => {
  const r = find("SG-0047");
  assert.match(taskCount(r), /1,506 shareholders · Distinct people unknown/);
  const csv = workCSV([r], "population", release.version);
  assert.match(
    csv,
    /"scale_basis","reported_value","reported_unit","reported_qualifier","reported_scope"/,
  );
  assert.match(csv, /"No distinct people count","1506","shareholders","exact"/);
  const sample = { ...r, impact: null };
  assert.match(taskCount({ ...sample, figures: [{}] }), /Separate figures/);
  assert.match(taskCount({ ...sample, figures: [] }), /No total reported/);
  assert.match(
    taskCount({
      ...r,
      impact: { value: 125, qualifier: "up to", unit: "people" },
      profile: { scale: { basis: "Possible number or upper bound" } },
    }),
    /up to 125 people · Possible extent only/,
  );
});

test("The correction finder searches across years and only links public incident IDs", () => {
  const html = contributionPage(records, requests, { new: "1" }, pack);
  assert.match(html, /id="evidence-finder"/);
  assert.doesNotMatch(
    contributionPage(records, requests, { id: "SG-3225" }, pack),
    /id="evidence-finder"/,
  );
  assert.equal(correctionMatches(records, " "), "");
  const rejected = correctionMatches(records, "<img src=x>");
  assert.match(rejected, /No matches/);
  assert.doesNotMatch(rejected, /<img/);
  const matches = correctionMatches(records, "lovebonito");
  assert.deepEqual(
    [...matches.matchAll(/href="([^"]+)"/g)].map((m) => m[1]),
    ["#contribute?id=SG-0026", "#contribute?id=SG-3225"],
  );
  assert.match(correctionMatches(records, "LingoAce"), /id=SG-5132/);
  assert.match(correctionMatches(records, "SG-3225"), /2019/);
  const many = correctionMatches(records, "SG-");
  assert.match(many, /latest 5/);
  assert.equal(many.match(/href=/g).length, 5);
});

test("The public mission and real starter sources are available before the app loads", () => {
  const about = sectionPreview("about", records, release);
  assert.equal(
    about.replace(
      /href="(guide|notices|newsroom|research|contribute|methodology|data|sources|releases)"/g,
      (_, key) => 'href="#' + (key === "methodology" ? "method" : key) + '"',
    ),
    aboutPage(),
  );
  assert.doesNotMatch(about, /href="#/);
  assert.doesNotMatch(aboutPage(false), /offline.html/);
  for (const route of ["contribute", "worklists"]) {
    const section = sectionPreview(route, records, release);
    for (const { id } of starterTasks)
      assert(section.includes("incidents/" + id + ".html"));
    assert.match(section, /read.html#register/);
    assert.match(section, /mailto:/);
    assert.doesNotMatch(section, /data:image/);
  }
});

test("The first question is open, worked examples are labelled and mail needs no copied template", () => {
  const html = contributionPage(records, requests, {}, pack);
  assert.ok(html.indexOf("SG-3550") < html.indexOf("Practise checking"));
  assert.ok(html.indexOf("Practise checking") < html.indexOf("SG-2029"));
  assert.ok(html.indexOf("Email a source") < html.indexOf("Download template"));
  const params = { task: "starter", id: "SG-3550", q: "local query" };
  const data = contributionData(records, params);
  const body = new URL(data.email).searchParams.get("body");
  assert.ok(body.includes(params.id) && body.includes(data.task.guide));
  assert(!body.includes(params.q));
});

test("The Contribute hub connects each audience without interrupting direct submissions", () => {
  const html = contributionPage(records, requests, {}, pack);
  for (const link of [
    "#research",
    "#api",
    "#contribute?id=SG-0057",
    "#SG-3225",

  ])
    assert.ok(html.includes('href="' + link + '"'), link);
  assert.ok(html.includes("mailto:hello@01-digital.com?subject=SafeSG%20collaboration&amp;body=Hi%20SafeSG"));
  assert.match(html, /MIT licence/);
  assert.match(html, /CC BY 4.0/);
  assert.match(html, /separate permission/);
  assert.match(find("SG-3225").geography.basis, /4,474.*5,561/);
  for (const params of [{ id: "SG-0057" }, { new: "1" }]) {
    const direct = contributionPage(records, requests, params, pack);
    assert.doesNotMatch(direct, /hub-paths|hub-notes/);
    assert.match(direct, /Email a source/);
  }
});

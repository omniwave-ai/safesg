import test from "node:test";
import assert from "node:assert/strict";
import { unpack } from "../scripts/editions.mjs";
import { detail, sourceLink } from "../src/detail.js";
import { editionIncident, recordCitation } from "../src/record-citation.js";

const { files } = unpack("data/editions/2026-12-16.14.json.gz");
const { records, release } = JSON.parse(files["incidents.json"]);
const record = (id) => records.find((r) => r.id === id);
const render = (id) => detail(record(id), release.version);

test("The copyable credit pins one incident and names its licence", () => {
  const r = record("SG-3225");
  const url =
    "https://breaches.01-digital.com/releases/2026-12-16.14/incidents/SG-3225";
  assert.equal(editionIncident(r, release.version), url);
  const html = recordCitation(r, release.version);
  const copy = html
    .match(/class="citation-text">(.+?)<\/p>/)[1]
    .replace(/<[^>]*>/g, "");
  assert.ok(
    copy.includes("SG-3225. Research edition 2026-12-16.14. CC BY 4.0."),
  );
  assert.ok(copy.endsWith(url));
  assert.ok(
    html.includes('href="https://creativecommons.org/licenses/by/4.0/"'),
  );
  assert.ok(
    html.includes(
      'href="https://breaches.01-digital.com/releases/2026-12-16.14/incidents.json"',
    ),
  );
  assert.ok(
    html.includes('href="https://breaches.01-digital.com/incidents/SG-3225"'),
  );
  const old = recordCitation(
    { ...r, title: "Earlier <title>?" },
    "2026-12-16.9",
  );
  assert.ok(old.includes("Earlier &lt;title&gt;? SG-3225"));
  assert.ok(old.includes("/releases/2026-12-16.9/incidents/SG-3225"));
  assert.ok(!old.includes(release.version));
});

test("Incident tools point to focusable local sections and preserve the record ID", () => {
  const r = record("SG-3225");
  for (const row of [r, { ...r, revisions: undefined }]) {
    const html = detail(row, release.version);
    const tools = html.match(/class="record-tools"[^>]*>([\s\S]*?)<\/div>/)[1];
    assert.deepEqual(
      [...tools.matchAll(/aria-controls="([^"]+)">([^<]+)/g)].map((m) =>
        m.slice(1),
      ),
      [
        ["record-citation", "Cite"],
        ["record-evidence", "Evidence"],
        ["record-corrections", "Corrections"],
      ],
    );
    assert.doesNotMatch(tools, /href=/);
    assert.match(tools, /class="copy-link">Copy link/);
    assert.match(tools, /class="link-result" role="status"/);
    assert.match(html, /id="record-citation"><summary>/);
    assert.match(html, /id="record-evidence"><h2 tabindex="-1">/);
    assert.match(html, /id="record-corrections"><h2 tabindex="-1">/);
    assert.match(html, /href="#contribute\?id=SG-3225"/);
  }
});

test("Published roles take precedence and claim labels follow exact source URLs", () => {
  const changi = render("SG-0004");
  assert.match(
    changi,
    /Organisation notice[\s\S]*No Singapore-only figure is given/,
  );
  const evidence = changi
    .split('id="record-evidence"')[1]
    .split("</section>")[0];
  assert.equal(
    (evidence.match(/<li>/g) || []).length,
    record("SG-0004").sources.length,
  );
  assert.doesNotMatch(
    evidence,
    /Several reports can draw on the same statement/,
  );
  assert.match(render("SG-0001"), /Updated 14 Dec 2026/);
  const r = record("SG-3225");
  const text = sourceLink(r.sources[0], [
    { key: "disclosed", url: r.sources[0].url },
    { key: "impact", url: r.sources[2].url },
  ]);
  assert.match(text, /Cited for public disclosure\./);
  assert.doesNotMatch(text, /figures|independent/i);
  assert.match(
    sourceLink({ url: r.sources[0].url, publisher: "A & B" }),
    /A &amp; B.*Publication date unknown/,
  );
});

test("Corrections retain every field citation while grouping identical explanations", () => {
  const r = record("SG-3225");
  const before = structuredClone(r.revisions);
  const html = render(r.id);
  const list = html.split('class="revisions"')[1].split("</details>")[0];
  assert.equal((list.match(/<a /g) || []).length, r.revisions.length);
  assert.equal(
    (list.match(/<li>/g) || []).length,
    new Set(before.map((c) => JSON.stringify([c.edition, c.reason]))).size,
  );
  assert.ok(
    list.indexOf(before.at(-1).edition) < list.indexOf(before[0].edition),
  );
  assert.deepEqual(r.revisions, before);
  assert.doesNotMatch(html, /No documented outcome|These groups may overlap/);
  assert.match(
    html,
    /The three data categories in paragraph 9 are mutually exclusive/,
  );
  const [effect] = record("SG-3342").profile.facts.consequences;
  assert(
    render("SG-3342").includes(
      effect.label + ' <a class="cite" href="' + effect.source + '"',
    ),
  );
});

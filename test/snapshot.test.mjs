import assert from "node:assert/strict";
import fs from "node:fs";
import { registerHooks } from "node:module";
import { join } from "node:path";
import test, { after, before } from "node:test";
import { unpack } from "../scripts/editions.mjs";
import { indexEditions } from "../scripts/record-index.mjs";
import { snapshotHTML } from "../src/snapshot.js";

// Exercise the actual Worker router and asset lookups in Node. Only the
// unrelated scanner's Cloudflare base class needs a stand-in.
async function loadWorker() {
  const hook = registerHooks({
    resolve(name, context, next) {
      if (name === "cloudflare:workers")
        return {
          url: "data:text/javascript,export class DurableObject {}",
          shortCircuit: true,
        };
      return next(name, context);
    },
  });
  try {
    return (await import("../src/worker.js")).default;
  } finally {
    hook.deregister();
  }
}

const worker = await loadWorker();
const early = "2026-12-16.9",
  revised = "2026-12-16.10",
  later = "2026-12-16.14";
const beforeMerge = "2026-12-14.10",
  afterMerge = "2026-12-14.11";
const records = new Map();
let root;

before(() => {
  fs.mkdirSync(".local", { recursive: true });
  root = fs.mkdtempSync(".local/snapshot-test-");
  const editions = [later, revised, early, afterMerge, beforeMerge].map(
    (version) => {
      const { files, summary } = unpack(`data/editions/${version}.json.gz`);
      const dir = join(root, summary.path);
      fs.mkdirSync(dir, { recursive: true });
      for (const name of ["manifest.json", "incidents.json"])
        fs.writeFileSync(join(dir, name), files[name]);
      records.set(version, JSON.parse(files["incidents.json"]).records);
      return summary;
    },
  );
  indexEditions(editions, root);
});
after(() => {
  if (root) fs.rmSync(root, { recursive: true, force: true });
});

const original = (version, id) => records.get(version).find((r) => r.id === id);
const url = (version, id) =>
  `https://breaches.01-digital.com/releases/${version}/incidents/${id}`;
const assets = {
  async fetch(request) {
    const { pathname, search } = new URL(request.url);
    assert.match(pathname, /^\/releases\/by-id\/SG-\d+\.json$/);
    assert.equal(search, "");
    const file = join(root, pathname);
    return fs.existsSync(file)
      ? new Response(fs.readFileSync(file))
      : new Response(null, { status: 404 });
  },
};
const get = (link, method = "GET", ASSETS = assets) =>
  worker.fetch(new Request(link, { method }), { ASSETS });

test("Widex keeps the dates and sources available in each edition", async () => {
  const id = "SG-3408";
  const index = JSON.parse(
    fs.readFileSync(join(root, "releases/by-id", id + ".json")),
  );
  assert.equal(index.editions[revised], index.editions[later]);
  assert.notEqual(index.editions[early], index.editions[revised]);
  assert.equal(original(early, id).disclosed, null);
  assert.equal(original(revised, id).disclosed, "2024-09-10");
  for (const version of [early, revised, later]) {
    const link = url(version, id);
    const page = await get(link + "?ref=test");
    assert.equal(page.status, 200);
    assert.match(page.headers.get("Content-Type"), /^text\/html/);
    const html = await page.text();
    assert.ok(html.includes(`rel="canonical" href="${link}"`));
    assert.ok(html.includes(`href="${link}.json"`));
    assert.match(html, /PDPC publication<\/dt><dd>21 May 2025/);
    const pdpc = version === early ? 1 : 2;
    assert.ok(
      html.includes(
        `PDPC notified</dt><dd>15 Jul 2024 <a href="#source-${pdpc}"`,
      ),
    );
    if (version === early) {
      assert.match(html, /Public disclosure date unknown/);
      assert.doesNotMatch(html, /WS Audiology|10 Sept? 2024|2024-09-10/);
    } else {
      assert.match(
        html,
        /Public disclosure<\/dt><dd>10 Sept? 2024 <a href="#source-1"/,
      );
      assert.match(html, /WS Audiology/);
      assert.doesNotMatch(html, /Public disclosure date unknown/);
    }
    const json = await get(link + ".json");
    assert.equal(json.status, 200);
    assert.match(json.headers.get("Content-Type"), /^application\/json/);
    assert.deepEqual(await json.json(), {
      edition: version,
      record: original(version, id),
    });
  }
});

test("Retired, not yet added and unknown records never fall back to a different edition", async () => {
  const old = await get(url(beforeMerge, "SG-5510") + ".json");
  assert.equal(old.status, 200);
  assert.deepEqual((await old.json()).record, original(beforeMerge, "SG-5510"));
  assert.ok(original(later, "SG-0047"));
  for (const link of [
    url(afterMerge, "SG-5510"),
    url(afterMerge, "SG-0047"),
    url(later, "SG-9999"),
    url("2026-12-16.9999", "SG-3408"),
  ]) {
    for (const suffix of ["", ".json"])
      assert.equal((await get(link + suffix)).status, 404);
  }
});

test("Snapshot requests support HEAD, reject POST and distinguish missing records from asset errors", async () => {
  const link = url(early, "SG-3408");
  for (const suffix of ["", ".json"]) {
    const response = await get(link + suffix, "HEAD");
    assert.equal(response.status, 200);
    assert.equal(response.body, null);
    assert.equal(response.headers.get("X-Robots-Tag"), "noindex");
    assert.equal(response.headers.get("X-Content-Type-Options"), "nosniff");
  }
  const post = await get(link, "POST");
  assert.equal(post.status, 405);
  assert.equal(post.headers.get("Allow"), "GET, HEAD");
  const wrong = {
    editions: { [early]: 0 },
    variants: [original(beforeMerge, "SG-5510")],
  };
  assert.equal(
    (await get(link, "GET", { fetch: () => Response.json(wrong) })).status,
    404,
  );
  assert.equal(
    (
      await get(link, "GET", {
        fetch: () => new Response(null, { status: 503 }),
      })
    ).status,
    502,
  );
});

test("The saved page escapes fields, source labels and the complete JSON transcript", () => {
  const r = original(early, "SG-3408");
  const html = snapshotHTML(
    {
      ...r,
      organisation: 'A & B "Holdings"',
      summary: "<pending>",
      sources: [
        {
          ...r.sources[0],
          publisher: "Research <desk>",
          url: "file:///local-only",
        },
      ],
    },
    early,
  );
  assert.match(html, /<p class="snapshot-org">A &amp; B &quot;Holdings&quot;<\/p>/);
  assert.match(html, /<p>&lt;pending&gt;<\/p>/);
  assert.match(html, /Research &lt;desk&gt;/);
  assert.match(
    html,
    /<pre>[^<]*&quot;summary&quot;: &quot;&lt;pending&gt;&quot;/,
  );
  assert.doesNotMatch(html, /<pending>|<desk>|href="file:/);
});

test("A modified archive fails verification before the index is written", () => {
  const folder = join(root, "releases", early);
  fs.appendFileSync(join(folder, "incidents.json"), "\n");
  assert.throws(
    () => indexEditions([{ version: early, path: "releases/" + early }], root),
    /Archive changed/,
  );
});

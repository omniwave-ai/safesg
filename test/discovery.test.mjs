import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseLinks,
  mergeQueue,
  collect,
  privateBatch,
  poll,
} from "../src/discovery.js";
const url = "https://www.channelnewsasia.com/singapore/example-123";
const body = (name, link = url) =>
  "<rss><channel><item><title><![CDATA[" +
  name +
  "]]></title><link>" +
  link +
  "</link></item></channel></rss>";
test("discovery keeps only approved links, drops live blogs and fingerprints headlines", async () => {
  const entries = await parseLinks(
    "cna",
    body("Data breach", url + "?tracking=yes") +
      body("Data leak", "https://example.org/singapore/unknown-123") +
      body("Data breach", url.replace("example", "cna-now-dec-16-live-blog")),
  );
  assert.equal(entries.length, 1);
  assert.equal(entries[0].url, url);
  assert.ok(!JSON.stringify(entries).includes("Data breach"));
  assert.deepEqual(await parseLinks("cna", body("Unrelated")), []);
  await assert.rejects(
    parseLinks(
      "cna",
      body("Data breach", "https://news.example/singapore/example-123"),
    ),
  );
  await assert.rejects(parseLinks("cna", "<rss/>"));
  const queue = mergeQueue([], [{ entries }], 100);
  const updated = await parseLinks("cna", body("Data breach update"));
  assert.deepEqual(mergeQueue(queue.entries, [{ entries }], 200), queue);
  assert.equal(
    mergeQueue(queue.entries, [{ entries: updated }], 300).entries[0].seen,
    100,
  );
  assert.equal(
    mergeQueue(queue.entries, [{ entries: updated }], 300).entries[0].changed,
    300,
  );
  assert.equal(mergeQueue(queue.entries, [], 15 * 86400000).entries.length, 0);
});
test("conditional requests and failures preserve the private queue", async () => {
  const cache = new Map();
  cache.put = cache.set;
  const a = await collect(
    cache,
    1000,
    async (url) =>
      new Response(body("data breach"), { headers: { etag: "a" } }),
  );
  assert.equal(a.entries.length, 1);
  const b = await collect(
    cache,
    400000,
    async (url, { headers }) =>
      new Response(null, {
        status: headers["If-None-Match"] === "a" ? 304 : 403,
      }),
  );
  assert.equal(b.checks.cna.code, 304);
  assert.equal(b.checks.ms_news.code, 403);
  assert.deepEqual(b.entries, a.entries);
  assert.equal(privateBatch(b).checks.cna, 304);
  assert.equal(
    (await poll("cna", {}, async () => new Response(null, { status: 503 })))
      .state.code,
    503,
  );
  assert.equal(privateBatch(null), null);
});

import samples from "./headlines.json" with { type: "json" };
test("Fast intake recognises indirect headlines and keeps leads private", async () => {
  for (const [group, headlines] of Object.entries(samples)) {
    for (const headline of headlines) {
      const found = await parseLinks("cna", body(headline));
      assert.equal(found.length, group === "include" ? 1 : 0, headline);
      if (found.length)
        assert.deepEqual(Object.keys(found[0]).sort(), [
          "fingerprint",
          "key",
          "url",
        ]);
    }
  }
});

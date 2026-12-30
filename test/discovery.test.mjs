import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseLinks,
  legacyInbox,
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

test("Singapore section pages use headline text, strip trackers and ignore unrelated markup", async () => {
  const story = "/news/singapore/story20261219-10177427";
  const finance = "/finance/singapore/story20261219-10178154";
  const fake = '<a href="/news/singapore/story20261219-10177111">资料外泄</a>';
  const markup = `<!doctype html>
    <script>${fake}</script><!--${fake}-->
    <a data-href="${story}5">顾客资料外泄</a>
    <a href="//wrong.test${story}">资料外泄</a>
    <a href="/ignored/..${story}1">资料外泄</a>
    <a href="${story}2">网络安全讲座</a>
    <a href="${story}#top" aria-label="系统遭入侵"></a>
    <a href="${story}?utm=1"><h3>系统遭入侵</h3></a>
    <a href="${finance}"><h3>个资是否外泄</h3></a>`;
  const news = await parseLinks("zaobao", markup);
  assert.deepEqual(
    news.map((x) => x.url),
    ["https://www.zaobao.com.sg" + story],
  );
  assert.equal(JSON.stringify(news).includes("系统"), false);
  assert.deepEqual(
    (await parseLinks("zaobao_finance", markup)).map((x) => x.url),
    ["https://www.zaobao.com.sg" + finance],
  );
  const update = await parseLinks(
    "zaobao",
    markup.replaceAll("系统遭入侵", "发生网安事故"),
  );
  assert.notEqual(news[0].fingerprint, update[0].fingerprint);
  const asia = await parseLinks(
    "asiaone",
    '<a href="/world/breach">Data breach</a><a href="/singapore/report">Personal data leaked</a>',
  );
  assert.deepEqual(
    asia.map((x) => x.url),
    ["https://www.asiaone.com/singapore/report"],
  );
});

test("Companies & Markets admits known business sections only", async () => {
  const base = "https://www.businesstimes.com.sg/companies-markets/";
  const approved = [
    "data-breach",
    "telcos-media-tech/seedly",
    "banking-finance/news",
  ];
  const paths = [
    ...approved,
    "unknown/seedly",
    "telcos-media-tech/a/b",
    "%2e%2e/news",
  ];
  const feed = paths
    .map((path) => body("Security breach", base + path))
    .join("");
  const found = await parseLinks("bt_companies", feed);
  assert.deepEqual(
    found.map((x) => x.url),
    approved.map((p) => base + p),
  );
  assert.deepEqual(
    (await parseLinks("business_times", feed)).map((x) => x.url),
    found.map((x) => x.url),
  );
  await assert.rejects(
    parseLinks(
      "bt_companies",
      body("data breach", base.replace(".sg/", ".sg.invalid/") + "news"),
    ),
  );
  await assert.rejects(parseLinks("unknown", feed));
});

test("A failed supplemental publisher leaves other private leads available", async () => {
  const storage = new Map();
  storage.put = storage.set;
  const result = await collect(storage, 1000, async (request) => {
    if (request.includes("www.asiaone.com"))
      return new Response('<a href="/singapore/story">Bank data breach</a>');
    if (request.includes("/finance/singapore"))
      return new Response("<!doctype html><html>Access restricted</html>");
    return new Response(null, { status: 403 });
  });
  const batch = privateBatch(result);
  assert.equal(Object.keys(batch.checks).length, 23);
  assert.equal(batch.checks.zaobao, 403);
  assert.equal(batch.checks.zaobao_finance, 0);
  assert.equal(batch.checks.asiaone, 200);
  assert.deepEqual(
    batch.entries.map((x) => x.key),
    ["asiaone"],
  );
});

test("Undated SG Kopitiam leads retain a URL and fingerprint, never a disclosure date", async () => {
  const url =
    "https://sgkopitiam.com/beyond-the-vines-yotpo-singapore-order-details/";
  const headline =
    "Beyond The Vines says Yotpo breach exposed some Singapore shoppers’ order details";
  const dated = (href) =>
    body(headline, href).replace(
      "</item>",
      "<pubDate>Fri, 18 Dec 2026 20:14:40 +0800</pubDate></item>",
    );
  const found = await parseLinks(
    "sgkopitiam",
    dated(url) +
      dated(url + "extra/") +
      dated("https://sgkopitiam.com.invalid/fake-post/") +
      body(
        "Hospital executive made unauthorised searches of patient records",
        "https://sgkopitiam.com/hospital-executive/",
      ) +
      body("Crime news", "https://sgkopitiam.com/local-news/"),
  );
  assert.deepEqual(
    found.map((item) => item.url),
    [url, "https://sgkopitiam.com/hospital-executive/"],
  );
  assert.deepEqual(Object.keys(found[1]).sort(), ["fingerprint", "key", "url"]);
});

test("Zaobao headlines about unauthorised access enter the private inbox", async () => {
  const url =
    "https://www.zaobao.com.sg/finance/singapore/story20261229-10221516";
  for (const hint of ["集团遭网络入侵", "约8000名员工或客户的资料被接触"]) {
    const rows = await parseLinks(
      "zaobao_finance",
      '<a href="' + url + '">' + hint + "</a>",
    );
    assert.deepEqual(
      rows.map((r) => r.url),
      [url],
    );
  }
});
test("official notices survive long sitemaps, without mixing old-client or external hosts", async () => {
  const path = "/newsroom/data-breach-at-example/";
  const url = "https://www.moh.gov.sg" + path;
  const xml =
    "<urlset>" +
    "<loc>https://www.moh.gov.sg/newsroom/policy/</loc>".repeat(1050) +
    "<loc>https://outside.example" +
    path +
    "</loc><loc>" +
    url +
    "</loc></urlset>";
  const entries = await parseLinks("official_moh", xml);
  assert.deepEqual(
    entries.map((x) => x.url),
    [url],
  );
  const batch = {
    checks: { official_moh: 200, cna: 200 },
    entries,
    errors: { official_moh: "timeout" },
  };
  assert.deepEqual(legacyInbox(batch), {
    checks: { cna: 200 },
    entries: [],
    errors: {},
  });
  assert.equal(batch.entries.length, 1);
});

test("Expanded sources stay on their approved hosts and sections and support old clients", async () => {
  const entries = [];
  for (const [key, host, path] of [
    ["official_pdpc", "www.pdpc.gov.sg", "/media-events/statement-data-breach"],
    [
      "official_imda",
      "www.imda.gov.sg",
      "/resources/press-releases-factsheets-and-speeches/2026/cyber-attack",
    ],
    [
      "st_business",
      "www.straitstimes.com",
      "/business/maybank-breach-raises-questions-about-cyberdefences",
    ],
    [
      "bt_tech",
      "www.businesstimes.com.sg",
      "/startups-tech/technology/data-breach",
    ],
  ]) {
    const doc = (link) =>
      key.startsWith("official_")
        ? "<url><loc>" + link + "</loc></url>"
        : body("Data breach", link);
    const url = "https://" + host + path;
    const rows = await parseLinks(
      key,
      doc(url) +
        doc("https://" + host + "/other/data-breach") +
        doc(url.replace(host, host + ".example.org")),
    );
    assert.deepEqual(
      rows.map((r) => r.url),
      [url],
    );
    entries.push(...rows);
  }
  const batch = {
    entries,
    checks: { cna: 200, official_csa: 200, st_business: 200 },
    errors: {},
  };
  assert.deepEqual(legacyInbox(batch, "3"), batch);
  assert.deepEqual(legacyInbox(batch, "2").checks, {
    cna: 200,
    official_csa: 200,
  });
  assert.equal(legacyInbox(batch, "2").entries.length, 0);
  assert.deepEqual(legacyInbox(batch).checks, { cna: 200 });
});

test("A short cybersecurity slug from the publisher sitemap remains a private lead", async () => {
  const rows = await parseLinks("mothership", "<urlset><loc>https://mothership.sg/2026/12/mt-alvernia-cybersecurity/</loc></urlset>");
  assert.equal(rows.length, 1);
});

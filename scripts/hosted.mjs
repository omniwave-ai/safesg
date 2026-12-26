// Exercise the hosted build in a closed browser context. No live requests.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs";
import { gzipSync } from "node:zlib";
import { records, archive, release, health } from "./load.mjs";
import { format, select, fourWeeks, shift } from "../src/model.js";
import { prepareHarm } from "./harm-scores.mjs";
import { batchSize } from "../src/batches.js";
import { level as timelineScore } from "../src/selection.js";
import { orderRows, highlights, recentDays } from "../src/reading.js";

prepareHarm(records);
const html = fs.readFileSync("dist/index.html", "utf8");
const bytes = gzipSync(html).length;
assert(bytes < 300000, "Hosted HTML exceeds 300 KB compressed");
assert(!html.includes("data:image/png;base64,"));
assert.match(html, /id="starter"/);
for (const r of records) {
  const page = fs.readFileSync(`dist/incidents/${r.id}.html`, "utf8");
  assert.doesNotMatch(
    page,
    /appears in the PDPC view only|No earlier public notice date has been assigned|The news report describes the PDPC decision/,
  );
}
const origin = "https://safesg.test/";
const b = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "chrome",
});
const errors = [];
const position = async (page, selector) => {
  await page.evaluate(() => document.fonts.ready);
  return page
    .locator(selector)
    .first()
    .evaluate((el) => ({
      top: el.getBoundingClientRect().top + scrollY,
      name: el.querySelector("strong").textContent,
    }));
};
const hasRecent =
  select(records, release.through, { mode: "listed", period: fourWeeks })
    .length > 0;
const enhanced = new Map();
const status = {
  site: "SafeSG",
  scan: { ...health, completed: new Date().toISOString() },
};
try {
  for (const width of [390, 1360]) {
    const p = await b.newPage({
      viewport: { width, height: width === 390 ? 844 : 900 },
      reducedMotion: "reduce",
    });
    p.setDefaultTimeout(5000);
    p.on("pageerror", (e) => errors.push(e.message));
    let mode = "",
      count = 0,
      unblock;
    const gate = new Promise((r) => (unblock = r));
    await p.route("**/*", async (route) => {
      const url = route.request().url();
      assert(url.startsWith(origin));
      const f = url.slice(origin.length) || "index.html";
      if (f === "status.json") {
        await gate;
        return route.fulfill({ json: status });
      }
      if (f.endsWith(".json")) {
        count++;
        if (mode === "fail") return route.fulfill({ status: 503, body: "" });
        if (mode === "delay") await new Promise((r) => setTimeout(r, 480));
        if (mode === "mixed" && f.startsWith("api/"))
          return route.fulfill({
            json: { edition: "other", record: { id: "unexpected" } },
          });
      }
      // Cloudflare serves canonical incident routes without the .html suffix.
      const canonical = /^incidents\/SG-\d+$/.test(f);
      return route.fulfill({ path: "dist/" + f + (canonical ? ".html" : "") });
    });
    const go = async (hash, selector) => {
      await p.goto(origin + "#" + hash);
      await p.waitForSelector(selector);
    };
    if (hasRecent) {
      await p.goto(origin);
      await p.waitForSelector("#rows .item.sg-line");
      enhanced.set(width, await position(p, "#rows .item"));
      // Never trap readers in a short four-week window, including when the
      // period ends before the first 25-row batch fills up.
      const recent = select(records, release.through, {
        mode: "listed",
        period: fourWeeks,
      });
      const total = select(records, release.through, { mode: "listed" });
      if (recent.length < total.length) {
        await p.locator("#rows").evaluate((root) => {
          while (root.querySelector(".show-more:not([hidden])"))
            root.querySelector(".show-more").click();
        });
        // The first automatic batch can arrive before Playwright reads the DOM.
        // Record the synchronous batch at the moment focus moves to the first older row.
        await p.locator("#rows").evaluate((root) => {
          root.addEventListener("focusin", function capture(event) {
            if (!event.target.matches("a.item")) return;
            root.dataset.olderShown = root.querySelectorAll("a.item").length;
            root.removeEventListener("focusin", capture);
          });
        });
        await p.locator(".show-older").press("Enter");
        assert.equal(
          await p.locator(".period[aria-pressed=true]").getAttribute("data-h"),
          "0",
        );
        const link = p.locator("#rows .item:focus");
        assert(
          (await link.getAttribute("href")).startsWith(
            "#" + total[recent.length].id + "?",
          ),
        );
        const n = Math.min(total.length, recent.length + batchSize);
        assert.equal(Number(await p.getAttribute("#rows", "data-older-shown")), n);
        if (n < total.length) {
          if (await p.locator("#rows .item").count() === n)
            await p.locator(".show-more").scrollIntoViewIfNeeded();
          const next = Math.min(n + batchSize, total.length);
          await p.waitForSelector('#rows[data-shown="' + next + '"]');
          assert.deepEqual(
            await p
              .locator("#rows .item")
              .evaluateAll((xs) => xs.map((a) => a.hash.split("?")[0])),
            total.slice(0, next).map((r) => "#" + r.id),
          );
          assert.equal(await link.count(), 1);
        }
        await p.selectOption("#sg-range", "28");
        assert(await p.isHidden('#chart'));
        await p.click('#sg-plot');
        await p.locator("#chart .day:enabled").first().click();
        assert.equal(await p.locator(".show-older").count(), 0);
        const pastOnly = total.find(
          (x) => x.sector && !recent.some((r) => x.sector === r.sector),
        );
        if (pastOnly) {
          await go(
            "register?days=28&sector=" + encodeURIComponent(pastOnly.sector),
            ".show-older",
          );
          assert.equal(await p.locator("#rows .item").count(), 0);
          await p.locator(".show-older").press("Enter");
          assert.equal(await p.inputValue("#sector"), pastOnly.sector);
          assert(
            (await link.getAttribute("href")).startsWith(
              "#" + pastOnly.id + "?",
            ),
          );
        }
      }
    }
    await go("register?days=0", "#sg-range");
    assert.equal(await p.inputValue("#sg-range"), "0");
    assert.equal(await p.locator(".scan-warning").isVisible(), false);
    assert.match(await p.innerText(".site-status"), /Checking/);
    unblock();
    await p.waitForSelector(".site-status[data-state=online]");
    assert.equal(count, 0);
    const all = select(records, release.through, { mode: "listed", period: 0 });
    const rows = p.locator("#rows .item");
    const ids = () =>
      rows.evaluateAll((xs) => xs.map((a) => a.hash.slice(1).split("?")[0]));
    if (!await p.isVisible("#sort")) await p.click("#filters");
    for (const sort of ["name", "largest", "oldest", "updated", "newest"]) {
      await p.selectOption("#sort", sort);
      assert.deepEqual(
        await ids(),
        orderRows(all, "listed", sort)
          .slice(0, 25)
          .map((r) => r.id),
      );
    }
    assert.equal(await p.locator("#endnote,.order-note").count(), 0);
    assert.equal(
      await p.locator(".chart-options,.history-coverage,.jump-list").count(),
      0,
    );
    assert.equal(await p.locator("header nav a[href='#notices']").count(), 1);
    assert.equal(await p.locator('header a[href="#contribute"]').count(), 1);
    for (const path of [
      "sources",
      "data",
      "organisations",
      "guide",
      "#releases",
      "#api",
      "#worklists",
      "notices",
      "#method",
      "#archive",
    ]) {
      assert.equal(
        await p.locator('footer .foot-links a[href="' + path + '"]').count(),
        1,
        path,
      );
    }
    const grow = async (id) =>
      p.locator(id).evaluate((root) => {
        while (root.querySelector(".show-more:not([hidden])")) {
          const prev = +root.dataset.shown;
          root.querySelector(".show-more").click();
          if (prev >= +root.dataset.shown) throw Error("No progress");
        }
      });
    await grow("#rows");
    assert.deepEqual(
      await ids(),
      all.map((r) => r.id),
    );
    assert.equal(count, 0);
    const deep = Math.min(records.length - 1, 337);
    mode = "fail";
    await rows.nth(deep).click();
    await p.waitForSelector(".load-message button");
    assert.equal(await rows.count(), all.length);
    mode = "";
    await p.getByRole("button", { name: "Retry" }).click();
    await p.waitForSelector(".detail");
    await p.goBack();
    await p.waitForSelector("#rows .item:focus");
    assert.equal(
      await rows.nth(deep).evaluate((x) => x === document.activeElement),
      true,
    );
    await p.fill("#q", "lovebonito");
    if (
      ["2026-12-14.15", "2026-12-16.1", "2026-12-16.2"].includes(
        release.version,
      )
    )
      assert.deepEqual(await ids(), ["SG-0026", "SG-3225"]);
    await p.click("#reset");
    // Default results open the permanent page. A custom range retains
    // the in-page reader and its cancellable fetch.
    if (hasRecent) {
      assert.match(
        await rows.first().getAttribute("href"),
        /^\/incidents\/SG-\d+$/,
      );
      await rows.first().click();
      await p.waitForSelector(".detail .ip-card");
      assert.equal(
        await p.getAttribute('link[rel="canonical"]', "href"),
        "https://breaches.01-digital.com" + new URL(p.url()).pathname,
      );
      await p.goBack();
      await p.waitForSelector("#rows .item");
    }
    await p.selectOption("#sg-range", "0");
    mode = "delay";
    await rows.first().click();
    await p.waitForSelector(".load-message:visible");
    await p.click('header a[href="#about"]');
    await p.waitForTimeout(560);
    assert.match(await p.innerText("main h1"), /About/);
    mode = "mixed";
    await go(all[0].id, ".detail");
    await p.waitForSelector(".detail .case-notes .cite");
    assert.match(await p.innerText(".detail"), new RegExp(all[0].id));
    mode = "";
    await go("data", ".data-scroll");
    assert.equal(await p.locator("#data-note").count(), 0);
    await p.click(".all-files>summary");
    const [saved] = await Promise.all([
      p.waitForEvent("download"),
      p.click('[data-file="incidents.csv"]'),
    ]);
    assert.equal(
      saved.url(),
      origin + "releases/" + release.version + "/incidents.csv",
    );
    assert.deepEqual(
      fs.readFileSync("dist/" + saved.url().slice(origin.length)),
      fs.readFileSync("dist/incidents.csv"),
    );
    mode = "";
    const fallback = all.find((r) => !r.disclosed);
    if (fallback) {
      await go(fallback.id, ".detail");
      await p.click(".record-citation summary");
      const cite = await p.innerText(".citation-text");
      assert(
        cite.includes(release.version) &&
          cite.includes("/incidents/" + fallback.id),
      );
      assert.equal(
        await p.getAttribute(".citation-file", "href"),
        "https://breaches.01-digital.com/releases/" +
          release.version +
          "/incidents.json",
      );
      // A clipboard denial must still leave the full citation selectable.
      await p.evaluate(() =>
        Object.defineProperty(navigator, "clipboard", {
          configurable: true,
          value: undefined,
        }),
      );
      await p.click(".copy-record");
      assert.equal(await p.inputValue(".record-citation input"), cite);
      await p.evaluate(() => delete navigator.clipboard);
      for (const text of [
        await p.innerText(".detail"),
        fs.readFileSync(`dist/incidents/${fallback.id}.html`, "utf8"),
      ]) {
        assert.doesNotMatch(text, /PDPC view only|Register through/i);
        if (fallback.regulatory.outcome === "Financial penalty") {
          assert.match(text, /PDPC decision published · (?:S\$[\d,]+ fine|Shared fine)/);
        } else {
          assert.match(text, /PDPC published (?:its warning|its directions|the voluntary undertaking|the outcome)/i);
        }
        assert(text.includes(format(fallback.regulatory.published)));
      }
    }
    // A nested two-column grid used to squeeze the first description into
    // a few letters on desktop even though the page itself did not overflow.
    await go("newsroom", 'a[href="#data?basis=pdpc"]');
    for (const [basis, n] of [
      ["pdpc", records.filter((r) => !r.disclosed).length],
      ["disclosure", records.filter((r) => r.disclosed).length],
    ]) {
      const link = p.locator('a[href="#data?basis=' + basis + '"]');
      assert.equal(await link.locator("b").innerText(), String(n));
      await link.click();
      await p
        .getByText(n + " of " + records.length + " incidents", { exact: true })
        .first()
        .waitFor();
      await go("newsroom", 'a[href="#data?basis=pdpc"]');
    }
    await go("about", ".resource-links");
    for(const route of ["guide","notices","newsroom","research","contribute"]) assert(await p.isVisible(`.resource-links a[href="#${route}"]`));
    for (const section of ["research"]) {
      await go(section, ".metric-lines dd");
      const readable = await p
        .locator(".metric-lines")
        .first()
        .evaluate((list) =>
          Array.from(list.querySelectorAll("dd")).every(
            (dd) => dd.clientWidth >= list.clientWidth / 2,
          ),
        );
      assert(readable, section + " descriptions at " + width);
    }
    await go("contribute?new=1", "#evidence-finder");
    await p.fill("#evidence-finder", "lovebonito");
    await p.click('#evidence-matches a[href="#contribute?id=SG-3225"]');
    await p.waitForSelector(".task-help");
    assert.match(await p.innerText(".task-help"), /SG-3225/);
    assert.doesNotMatch(p.url(), /lovebonito/i);
    const form = new URL(
      await p.getAttribute(
        '.contribution-actions a[href^="https://github.com/"]',
        "href",
      ),
    );
    assert.match(form.searchParams.get("record"), /SG-3225$/);
    await go("sources", ".sourceList");
    assert.match(await p.innerText("main"), /How we count/);
    await go("archive", "#reports .publication");
    await grow("#reports");
    assert.equal(await p.locator(".publication").count(), archive.length);
    await go("organisations?q=SITA", ".library-entry");
    const result = p
      .locator(".library-entry")
      .filter({ hasText: "Singapore Airlines" });
    assert.match(await result.innerText(), /Service provider · SITA/);
    assert.match(await result.innerText(), /SG-2018 · Disclosed 4 Mar 2021/);
    await go("organisations?q=sg3185", ".library-entry");
    assert.match(
      await p.innerText(".library-entry"),
      /SG-3185 · Disclosed 24 May 2019/,
    );
    await p.click(".library-link");
    await p.waitForSelector(".org-history");
    assert.equal(await p.locator(".org-history").count(), 2);
    await p.locator(".org-history .history-link").last().click();
    await p.click('.sg-crumbs a[href*="#organisations"]');
    await p.waitForSelector(".org-history .history-link:focus");
    await go("patterns?mode=news&days=0", "#chart-export");
    async function getDownload(selector) {
      const [file] = await Promise.all([
        p.waitForEvent("download"),
        p.click(selector),
      ]);
      return fs.readFileSync(await file.path(), "utf8");
    }
    const year = select(records, release.through, { mode: "news" }).filter(
      (r) => r.disclosed.startsWith("2024"),
    ).length;
    assert.ok(
      (await getDownload("#chart-export")).includes(
        `"public_disclosure","all","2024-01-01","2024-12-31","${year}"`,
      ),
    );
    await go("releases", ".comparison-controls");
    await p
      .locator(".comparison-controls select")
      .first()
      .selectOption("2026-12-14.7");
    await p
      .locator(".comparison-controls select")
      .last()
      .selectOption("2026-12-16.6");
    assert.match(await p.innerText(".comparison-counts"), /49 of 402/);
    assert.equal(
      (await getDownload(".comparison-controls button")).trim().split("\r\n")
        .length,
      407,
    );
    await p.click(".comparison-pages button:last-child");
    await p.locator(".comparison-row .history-link").first().click();
    await p.click('.sg-crumbs a[href*="#releases"]');
    await p.waitForSelector(".comparison-row .history-link:focus");
    assert.match(p.url(), /page=2/);
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await p.clock.setFixedTime(new Date(release.through + "T23:59:00+08:00"));
    await p.goto(origin);
    await p.waitForSelector("#rows .item");
    await p.waitForSelector("#sg-range");
    assert.equal(await p.locator("#density,.followups a:visible").count(), 0);
    const links = p.locator(".followups a");
    const visible = p.locator("#rows .item");
    const edges = await visible.evaluateAll(rows => rows.map(row => {
      const date = row.querySelector("time").getBoundingClientRect();
      return Math.round(innerWidth <= 850 ? date.right : date.left);
    }));
    assert(new Set(edges).size <= 1, "Listing dates must stay aligned");
    const search = p.getByRole("searchbox", { name: "Search by organisation or incident ID" });
    const inputTop = () =>
      search.evaluate((el) => el.getBoundingClientRect().top + scrollY);
    assert.equal(await search.count(), 1);
    assert.equal(await p.locator(".intro input").count(), 0);
    assert(
      await search.evaluate((el) => {
        const chart = document.querySelector("#chart");
        const list = document.querySelector("#summary");
        return (
          chart.hidden &&
          el.getBoundingClientRect().bottom <=
            list.getBoundingClientRect().top &&
          list.compareDocumentPosition(chart) &
            Node.DOCUMENT_POSITION_FOLLOWING &&
          el.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING
        );
      }),
      "Search should precede the results and collapsed chart",
    );
    assert(await inputTop() < p.viewportSize().height);
    await search.scrollIntoViewIfNeeded();
    const top = await inputTop();
    const highlightsBefore = await links.allTextContents();
    for (const [i, x] of highlights(records, release.through).entries()) {
      const a = links.nth(i);
      assert.equal(await a.getAttribute("href"), "/incidents/" + x.record.id);
      assert.equal(await a.locator(".recent-status").count(), 0);
      assert.equal(
        await a.locator("time").innerText(),
        format(x.record.disclosed, false),
      );
      assert((await a.locator(".recent-effect").innerText()).trim());
      const score = timelineScore(x.record) || "Unknown";
      assert.equal(await a.locator(".recent-rating").count(), 1);
      assert.equal(await a.locator(".recent-rating").textContent(), "Potential harm " + score);
      const row = visible.and(p.locator('[href="/incidents/' + x.record.id + '"]'));
      await row.waitFor();
      assert((await row.locator(".story-title").innerText()).trim());
      assert.equal(await row.locator("time").getAttribute("datetime"), x.date);
      const rating = await row.locator(".sg-rating").innerText();
      assert.equal(
        rating.replace(/^Potential harm ·\s*/, "").replace(/\s*(\d+ of \d+ groups rated)$/, " ($1)"),
        score,
      );
    }
    await search.fill("no-such-incident-xyz");
    assert.equal(await p.locator("#rows .item").count(), 0);
    assert.equal(await p.locator("#chart .day:enabled").count(), 0);
    assert.deepEqual(await links.allTextContents(), highlightsBefore);
    assert.equal(
      await p.locator(".followups a:visible").count(),
      0,
    );
    assert.equal(await inputTop(), top);
    assert(await search.evaluate((el) => el === document.activeElement));
    await p.click(".clear-empty");
    assert.equal(await search.inputValue(), "");
    assert(await p.isVisible("#rows .item"));
    for (let offset = 0; offset <= recentDays; offset++) {
      const date = shift(release.through, offset);
      if (offset) {
        await p.clock.setFixedTime(new Date(date + "T00:00:01+08:00"));
        await p.evaluate(() =>
          document.dispatchEvent(new Event("visibilitychange")),
        );
      }
      if (await links.count()) {
        assert.equal(
          Number(await p.innerText(".disclosure-count strong")),
          await links.count(),
        );
      }
      assert.deepEqual(
        await links.evaluateAll((as) => as.map((a) => a.pathname)),
        highlights(records, date).map((x) => "/incidents/" + x.record.id),
      );
      assert.equal(
        await p.locator(".recent-summary,.scan-warning,.register-size").count(),
        0,
      );
      assert(await p.isHidden("#chart"));
      assert.equal(await p.getAttribute("#sg-plot", "aria-expanded"), "false");
      assert.equal(await p.locator("#trend").count(), 0);
    }
    assert.equal(await p.locator(".followups").count(), 0);
    assert(await p.isVisible(".tools #q"));
    if (hasRecent) {
      await p.click("#sg-plot");
      assert(await p.isVisible("#chart"));
      assert.equal(await p.getAttribute("#sg-plot", "aria-expanded"), "true");
    }
    const pilot = "https://breaches.01-digital.com/methodology/personal-harm";
    await go("method", ".harm-pilot");
    assert.equal(await p.getAttribute(".harm-pilot a", "href"), pilot);
    await go("impact", ".ip-matrix summary");
    await p.click(".ip-matrix details.explain summary");
    assert(await p.isVisible('.ip-matrix a[href="' + pilot + '"]'));
    await p.close();
    console.log("Hosted", width, "passed. Compressed HTML", bytes);
  }
  const p = await b.newPage({ javaScriptEnabled: false });
  p.setDefaultTimeout(5000);
  // Match the standalone page routes served by the live host.
  const fileFor = (url) => {
    assert(url.startsWith(origin));
    const name = new URL(url).pathname.slice(1) || "index";
    return "dist/" + (name.includes(".") ? name : name + ".html");
  };
  await p.route("**/*", (r) => r.fulfill({ path: fileFor(r.request().url()) }));
  const checkNavigation = async () => {
    const links = await p
      .locator("header a, footer a")
      .evaluateAll((items) => items.map((a) => a.href));
    for (const href of links) {
      if (!href.startsWith(origin)) continue;
      assert(fs.existsSync(fileFor(href)), href);
      const target = new URL(href);
      if (target.hash && target.pathname === new URL(p.url()).pathname)
        assert.equal(await p.locator(target.hash).count(), 1, href);
    }
  };
  await p.goto(origin);
  await checkNavigation();
  // Layout-shift observers can miss a jump when the whole list is replaced.
  for (const [width, live] of enhanced) {
    await p.setViewportSize({ width, height: 900 });
    const starter = await position(p, "#starter .item");
    assert.equal(starter.name, live.name);
    assert(
      Math.abs(starter.top - live.top) <= 4,
      `First incident moved at ${width}px from ${starter.top} to ${live.top}`,
    );
  }
  assert(await p.isVisible("#starter #chart + .first-load"));
  await p.click('.first-load [href="read#register"]');
  const incidentLinks = await p
    .locator('#register a[href^="incidents/"]')
    .evaluateAll((links) => links.map((a) => a.href));
  assert.deepEqual(
    incidentLinks.sort(),
    records.map((r) => origin + "incidents/" + r.id).sort(),
    "Static reader must directly link every canonical incident exactly once",
  );
  await checkNavigation();
  await p.click('footer a[href="#archive"]');
  assert.equal(await p.locator("#archive:target li a").count(), archive.length);
  await p.click('header a[href="about"]');
  await checkNavigation();
  await p.click('header a[href="contribute"]');
  assert.equal(new URL(p.url()).pathname, "/contribute");
  await p.click('footer a[href="newsroom"]');
  assert.equal(new URL(p.url()).pathname, "/newsroom");
  await p.click('footer a[href="research"]');
  assert.equal(new URL(p.url()).pathname, "/research");
  await p.click('footer a[href="api"]');
  assert.equal(
    await p.locator('main a[href="api/v1/incidents.json"]').count(),
    1,
  );
  await p.click('footer a[href="read#archive"]');
  assert.equal(await p.locator("#archive:target li a").count(), archive.length);
  await p.close();
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}

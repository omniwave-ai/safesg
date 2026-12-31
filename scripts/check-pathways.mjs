// Exercise the production HTML and assets without contacting the live service.
import assert from "node:assert/strict";
import fs from "node:fs";
import { chromium, webkit } from "playwright";
import { chooseRange, followNavigation } from "./navigation-test.mjs";
import { records, release } from "./load.mjs";
import { buckets, select } from "../src/model.js";
import { upcoming } from "../src/issue.js";

import { discoveryPosition } from "../src/ticker.js";
import { singaporeDay } from "../src/advisories.js";
const origin = "http://localhost";
const recent = select(records, release.through, { mode: "news", period: 90 });
const bins = buckets(recent, release.through, "news", 90);

async function journey(browser, width, height, scripted = true) {
  const touch = width <= 800;
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: touch,
    isMobile: touch,
    javaScriptEnabled: scripted,
    reducedMotion: "reduce",
  });
  const errors = [];
  page.setDefaultTimeout(6500);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = "dist/" + (url.pathname.slice(1) || "index.html");
    const local = fs.existsSync(path + ".html") ? path + ".html" : path;
    if (
      url.origin !== origin ||
      request.method() !== "GET" ||
      !fs.existsSync(local)
    ) {
      errors.push(request.method() + " " + url);
      return route.abort();
    }
    return route.fulfill({ path: local });
  });
  const act = touch ? "tap" : "click";
  const open = (selector) => page.locator(selector).first()[act]();
  const fits = async () => {
    await page.evaluate(() => document.fonts.ready);
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      page.url(),
    );
  };
  const visit = async (path, selector) => {
    await page.goto(origin + path);
    await page.waitForSelector(selector);
    await fits();
  };
  const start = () => visit("/", scripted ? "#rows .item" : "#starter .item");
  try {
    await start();
    const cards = page.locator(".sg-discover");
    assert.equal(await cards.count(), 1);
    assert.equal(
      await cards.evaluate(
        (node) =>
          [...document.querySelectorAll(".item")].filter(
            (a) =>
              a.compareDocumentPosition(node) &
              Node.DOCUMENT_POSITION_FOLLOWING,
          ).length,
      ),
      discoveryPosition(select(records,release.through,{mode:"listed", period:28}),singaporeDay()),
    );
    assert.equal(await page.locator(".sg-spark i").count(), bins.length);
    assert(
      (await cards.textContent()).includes(
        recent.length + " public disclosure",
      ),
    );
    assert.deepEqual(
      await cards
        .locator("a")
        .evaluateAll((links) => links.map((a) => a.pathname)),
      ["/notices", "/collections", "/patterns"],
    );
    assert.equal(await page.isVisible(".sg-choice p"), width > 760);
    if (scripted) {
      await open(".compact-toggle");
      assert(await cards.isHidden());
      await open(".compact-toggle");
      await page.fill("#q", "SingHealth");
      assert.equal(await cards.count(), 0);
      await page.fill("#q", "");
      assert(await cards.isVisible());
      await page.selectOption("#sort", "oldest");
      assert.equal(await cards.count(), 0);
      await page.selectOption("#sort", "newest");
      await chooseRange(page, 90);
      assert.equal(await cards.count(), 0);
      await chooseRange(page, 28);
      await open("[data-feed=updates]");
      assert(await cards.isHidden());
      await open("[data-feed=new]");
      assert(await cards.isVisible());
    }
    for (const [name, count] of [
      ["sg-collections", 8],
      ["sg-advice", 2],
      ["sg-research", 9],
    ]) {
      if (touch && (await page.isHidden("header nav")))
        await open(".sg-menu summary");
      const group = page.locator("header nav ." + name);
      await group.locator("summary")[act]();
      await fits();
      const items = group.locator("a:visible");
      assert.equal(await items.count(), count);
      assert(
        await items.evaluateAll((list) =>
          list.every((a) => {
            const rect = a.getBoundingClientRect();
            return (
              rect.left >= 0 && rect.right <= innerWidth && rect.height >= 44
            );
          }),
        ),
        name + " " + width,
      );
      // Switch directly to the next group, including on touch screens.
      assert.equal(await page.locator("header nav details[open]").count(), 1);
    }
    await followNavigation(
      page,
      'header .sg-research a[href$="newsroom"]',
      act,
    );
    await page.waitForSelector(
      scripted ? 'body[data-view="newsroom"] main h1' : "#starter h1",
    );
    await fits();
    if (!scripted) return;
    await start();
    await open('.sg-choice[href="/notices"]');
    await page.waitForSelector("#notice-finder");
    await start();
    await open('.sg-choice[href="/collections"]');
    await page.waitForSelector(".collection-page");
    await open('main a[href="/sectors/healthcare"]');
    await page.waitForSelector(".collection-analysis");
    await fits();
    await open('.collection-analysis a[href^="/patterns"]');
    await page.waitForSelector("#sector");
    assert.equal(await page.inputValue("#sector"), "Healthcare");
    assert.equal(await page.inputValue("#basis"), "news");
    await start();
    await open('.sg-choice[href="/patterns"]');
    await page.waitForSelector("#chart-export");
    await open('.sg-onward a[href="/impact"]');
    await page.waitForSelector(".ip-summary");
    await open('.sg-onward a[href="/methodology/personal-harm"]');
    await page.waitForSelector("#main");
    await start();
    await open(".sg-issue");
    await page.waitForSelector("#preview-title");
    assert.equal(await page.innerText("#preview-title"), upcoming.title);
    await fits();
    await visit("/incidents/SG-0057", ".sg-wider");
    assert.equal(await page.locator(".sg-wider a").count(), 1);
    assert.match(
      await page.innerText(".org-link"),
      /National Healthcare Group · 2 incidents/,
    );
    await open(".org-link");
    await page.waitForSelector(".organisation-title");
    await open('.sg-wider a[href="/sectors/healthcare"]');
    await page.waitForSelector(".collection-analysis");
    assert.equal(
      await page.locator(".collection-period li").count(),
      records.filter((r) => r.sector === "Healthcare").length,
    );
    await visit("/incidents/SG-0066", ".sg-wider");
    await open(".compare-collections");
    await page.waitForSelector("#rows .item");
    assert.equal(await page.inputValue("#sector"), "Travel");
    assert.equal(await page.inputValue("#range"), "0");
    assert(await cards.isHidden());
    await open("#rows .item");
    await page.waitForSelector(".case-cover");
    await page.goBack();
    await page.waitForSelector("#rows .item");
    assert.equal(await page.inputValue("#sector"), "Travel");
    await visit("/incidents/SG-2027", ".sg-wider");
    await open('.sg-wider a[href="/topics/vendor-breaches"]');
    await page.waitForSelector(".collection-analysis");
    await visit("/incidents/SG-0049", ".sg-wider");
    await open('.reader-action a[href="/guide"]');
    await page.waitForSelector(".sg-onward");
    await fits();
  } finally {
    await page.close();
    assert.deepEqual(errors, []);
  }
}
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch();
  try {
    for (const [width, height, scripted] of [
      [390, 844, true],
      [1440, 960, true],
      [320, 640, false],
      [801, 900, false],
    ]) {
      await journey(browser, width, height, scripted);
      console.log(
        engine.name(),
        width,
        scripted ? "interactive" : "static",
        "passed",
      );
    }
  } finally {
    await browser.close();
  }
}

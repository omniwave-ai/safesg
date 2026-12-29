// Exercise the built homepage with real touch, keyboard and pointer events.
// All routes are local, including the alert dialog. No subscription is sent.
import assert from "node:assert/strict";
import fs from "node:fs";
import { chromium, webkit } from "playwright";
import { chooseRange } from "./navigation-test.mjs";

async function check(browser, width, height) {
  const touch = width <= 800;
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: touch,
    isMobile: touch,
    reducedMotion: "no-preference",
  });
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const act = (selector) => (touch ? page.tap(selector) : page.click(selector));
  const q = page.locator("#q");
  const ids = () =>
    page
      .locator("#rows a.item")
      .evaluateAll((links) => links.map((link) => link.hash.split("?")[0]));
  const fits = async () =>
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      page.url(),
    );
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    const path = "dist/" + (url.pathname.slice(1) || "index.html");
    if (url.hostname !== "localhost" || !fs.existsSync(path))
      return route.abort();
    return route.fulfill({ path });
  });
  try {
    await page.goto("http://localhost/");
    await q.waitFor();
    await page.evaluate(() => document.fonts.ready);
    await fits();
    if (width === 390)
      assert(
        (await page.locator("#rows .item strong").first().boundingBox()).y <
          500,
      );
    if (touch) await act(".sg-menu summary");
    const advice = "header nav .sg-advice summary";
    if (!touch) {
      const link = page.locator("header nav .sg-collections summary");
      const underline = () =>
        link.evaluate((el) => getComputedStyle(el, "::before").transform);
      const before = await underline();
      await link.hover();
      await page.waitForTimeout(240);
      assert.notEqual(await underline(), before);
      await link.click();
      // Check every rendered frame. A centred panel must not slide off the
      // viewport while the menu fades in, even one pixel above mobile.
      const panel = page.locator("header .sg-collections .sg-groups");
      assert(await panel.evaluate(async (el) => {
        let first;
        for (let i = 0; i < 18; i++) {
          await new Promise(requestAnimationFrame);
          const { left, right } = el.getBoundingClientRect();
          first ??= left;
          if (left < 0 || right > innerWidth || Math.abs(first - left) > 1) return false;
        }
        return true;
      }));
      await link.click();
    }
    if (touch) await act("header nav .sg-collections summary");
    await act(advice);
    await page.waitForSelector("header nav .sg-advice[open] a");
    await page.keyboard.press("Escape");
    assert(await page.isVisible(advice + ":focus"));
    if (touch) await act(".sg-menu summary");
    await act(".sg-nav-alert");
    await page.waitForSelector(".sg-mail[open]");
    await fits();
    await page.keyboard.press("Escape");
    await page.waitForSelector(".sg-mail", { state: "hidden" });
    await act("[data-feed=updates]");
    assert(await page.isHidden("#rows"));
    await act("[data-feed=new]");
    assert(await page.isHidden("#chart"));
    await chooseRange(page, 90);
    await q.fill("SingHealth");
    const expected = await ids();
    assert(expected.length > 0);
    await q.fill("Sing Health");
    assert.deepEqual(await ids(), expected);
    assert.equal(await page.inputValue("#range"), "0");
    await q.fill("sing");
    await fits();
    await q.press("ArrowDown");
    assert.equal(
      await q.getAttribute("aria-activedescendant"),
      "name-option-0",
    );
    await q.press("Escape");
    assert.equal(await q.inputValue(), "sing");
    assert(await page.isHidden("#name-options"));
    await q.fill("Sing Heal");
    const option = page.locator("#name-options [role=option]").first();
    assert.equal(await option.textContent(), "SingHealth");
    if (touch) await option.tap();
    else {
      await q.press("ArrowDown");
      await q.press("Enter");
    }
    assert.equal(await q.inputValue(), "SingHealth");
    assert.match(page.url(), /org=1/);
    assert(await page.isHidden("#name-options"));
    await act("#active-filters button");
    assert.deepEqual(await ids(), expected);
    await q.fill('no match <b> & "test"');
    assert.equal(await page.locator(".empty-results b").count(), 0);
    await act(".clear-empty");
    assert.equal(await page.inputValue("#range"), "90");
    if (width <= 760) await act("#filters");
    await page.selectOption("#sector", "Healthcare");
    await page.selectOption("#state", "Confirmed");
    if (width <= 760) await act("#filters");
    assert.equal(
      await page.locator("#active-filters button:visible").count(),
      3,
    );
    await fits();
    await act("#active-filters button:last-child");
    assert.equal(await page.inputValue("#sector"), "");
    assert.equal(await page.inputValue("#range"), "90");
    await act(".timeline-heading");
    const bar = page.locator("#chart .day:enabled").first();
    if (!touch) {
      await bar.hover();
      await page.waitForSelector(".chart-preview:visible");
    }
    await bar.click();
    await act(".timeline-heading");
    await act("#clear");
    assert(await page.isHidden("#clear"));
    await act("#reset");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await act(".compact-toggle");
    assert(await page.isHidden("#rows .story-title"));
    assert(
      await page
        .locator("header nav > a")
        .first()
        .evaluate(
          (el) =>
            parseFloat(getComputedStyle(el, "::before").transitionDuration) <
            0.01,
        ),
    );
    await fits();
    assert.deepEqual(errors, []);
    console.log(
      "Timeline UX passed",
      browser.browserType().name(),
      width,
      height,
    );
  } finally {
    await page.close();
  }
}
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch();
  try {
    for (const [width, height] of [
      [390, 844],
      [1440, 960],
      [320, 640],
      [800, 900],
      [801, 900],
    ])
      await check(browser, width, height);
  } finally {
    await browser.close();
  }
}

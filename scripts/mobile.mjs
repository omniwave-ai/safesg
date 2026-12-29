import { followNavigation, chooseRange } from "./navigation-test.mjs";
// Exercise the generated, offline register with touch events in both engines.
import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { release } from "./load.mjs";

const base = pathToFileURL("dist/offline.html").href;
async function check(browser, width, height) {
  const p = await browser.newPage({
    viewport: { width, height },
    hasTouch: true,
    isMobile: true,
    reducedMotion: "reduce",
  });
  const errors = [];
  p.setDefaultTimeout(5000);
  p.on("pageerror", (e) => errors.push(e.message));
  const fit = async () =>
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      p.url(),
    );
  const field = async (key) => {
    await p.waitForFunction((k) => {
      const cell = document
        .querySelector(`[data-by="${k}"]`)
        ?.getBoundingClientRect();
      const pinned = document
        .querySelector("th.d-organisation")
        .getBoundingClientRect();
      const frame = document
        .querySelector(".data-scroll")
        .getBoundingClientRect();
      return (
        Math.abs(pinned.left - frame.left) <= 2 &&
        Math.abs(cell.left - pinned.right) <= 2 &&
        cell.right <= frame.right + 1
      );
    }, key);
  };
  try {
    await p.goto(base + "#register?days=7");
    await p.waitForSelector(".tools .timeline-heading");
    assert.equal(await p.getAttribute(".period[aria-pressed=true]", "data-h"), "7");
    assert(await p.isVisible("#chart"));
    await p.evaluate(() => document.fonts.ready);
    assert.equal(await p.locator(".intro .safety-note").count(), 0);
    assert.equal(await p.locator(".followups a:visible").count(), await p.locator(".followups a").count());
    const latest = p.locator("#rows .item").first();
    if (await latest.count()) {
      const id = (await latest.getAttribute("href")).split("?")[0];
      await latest.tap();
      await p.waitForSelector(".detail");
      assert(p.url().includes(id));
      await p.locator('.sg-crumbs a[href*="#register?"]').tap();
      await p.waitForSelector("#rows .item:focus");
      assert.match(p.url(), /days=7/);
    }
    await p.fill("#q", "LingoAce");
    await p.press("#q", "Enter");
    assert.equal(await p.getAttribute(".period[aria-pressed=true]", "data-h"), "0");
    await p.waitForSelector('#rows .item[href^="#SG-5132"]');
    // Largest sort shows the population alongside the title. Restrict the
    // dates again so the explicit all-dates recovery is still exercised.
    await p.selectOption("#sort", "largest");
    await chooseRange(p, 7);
    await p.tap("#earlier a");
    const result = p.locator('#rows .item[href^="#SG-5132"]:focus');
    await result.waitFor();
    const box = await result.boundingBox();
    assert(
      box.y >= 0 && box.y < height,
      "Reveal first result after widening dates",
    );
    assert.match(await result.innerText(), /557,144 users worldwide/);
    const years = p.locator(".annual .day span");
    assert(await years.first().isVisible());
    assert(await years.last().isVisible());
    const ticks = await p
      .locator(".annual .day span:visible")
      .evaluateAll((els) =>
        els.map((el) => el.getBoundingClientRect().toJSON()),
      );
    assert(
      ticks.every((t, i) => !i || t.top >= ticks[i - 1].bottom || t.left >= ticks[i - 1].right),
      "Year labels overlap",
    );
    await p.locator('#rows .item[href^="#SG-5132"]').tap();
    assert.match(
      await p.locator(".market-summary").innerText(),
      /Singapore figure unknown/,
    );
    await p.locator('.sg-crumbs a[href*="#register?"]').tap();
    await result.waitFor();
    await p.fill("#q", "");
    await chooseRange(p, 28);
    await p.waitForSelector("#chart .day");
    if (width <= 760) {
      assert.equal(await p.locator("#trend").count(), 0);
      assert(await p.isVisible("#chart"));
      await p.waitForSelector("#chart");
      assert.equal(
        await p.locator("#choose-date,.history-coverage,.jump-list").count(),
        0,
      );
    }
    assert(
      await p
        .locator(".day span:visible")
        .evaluateAll((els) => els.filter((e) => e.textContent).length >= 5),
    );
    if (await p.locator(".day:enabled").count()) {
      const bar = p.locator(".day:enabled").last();
      const total = Number(await bar.locator("b").textContent());
      assert(await p.isVisible("#chart .sg-date"));
      assert(await p.locator("#chart .plot").evaluate(el => el.scrollWidth <= el.clientWidth + 2));
      await p.selectOption("#chart .sg-date", await bar.getAttribute("data-i"));
      assert.equal(await p.locator("#rows .item").count(), total);
      await p.selectOption("#chart .sg-date", "");
      assert(await p.isHidden("#clear"));
      await bar.tap();
      assert.equal(await p.locator("#rows .item").count(), total);
      await p.tap("#clear");
    }
    assert.equal(await p.locator(".counts, .date-basis").count(), 0);
    if (!(await p.isVisible("#basis"))) await p.tap("#filters");
    assert.equal(await p.inputValue("#basis"), "listed");
    await p.selectOption("#basis", "occurred");
    assert.equal(await p.inputValue("#basis"), "occurred");
    assert.match(p.url(), /days=28/);
    await fit();
    if (width <= 760) {
      await p.tap("#filters");
      assert(await p.isVisible("#active-filters button"));
      await p.tap("#active-filters button");
      assert.equal(await p.inputValue("#basis"), "listed");
      await p.tap("#filters");
      await p.selectOption("#basis", "occurred");
    }
    await p.selectOption("#basis", "pdpc");
    await chooseRange(p, 0);
    const target = p.locator(".annual .day:enabled").first();
    const expected = Number(await target.locator("b").innerText());
    await target.tap();
    await p.waitForSelector("#clear:visible");
    assert.equal(await p.inputValue("#basis"), "pdpc");
    assert.equal(
      await p.locator("#rows").getAttribute("data-total"),
      String(expected),
    );
    assert.equal(
      await p.locator("#rows .item").count(),
      Math.min(expected, 25),
    );
    assert.equal(await target.getAttribute("aria-pressed"), "true");
    await target.tap();
    assert(await p.isHidden("#clear"));
    assert.equal(await target.getAttribute("aria-pressed"), "false");
    await fit();
    await p.goto(base + "#patterns?days=90");
    await p.waitForSelector("#chart");
    for (const label of ["Weekly", "Monthly", "Yearly"]) {
      await p.locator(".period", { hasText: label }).tap();
      const ticks = await p.locator("#chart .day").evaluateAll(bars =>
        bars.map(bar => bar.getBoundingClientRect().left));
      assert(ticks.every((x, i) => !i || x > ticks[i - 1]), label + " must read left to right");
      await fit();
    }
    await p.locator(".pattern-more > summary").tap();
    await fit();
    await p.goto(base + "#impact");
    await p.waitForSelector("#impact-grid");
    assert.equal(await p.locator("#impact-grid.labelled").count(), width <= 760 ? 1 : 0);
    if (width <= 760) await p.tap(".matrix-toggle");
    await p.waitForSelector("#impact-grid:not(.labelled)");
    assert(await p.locator("#impact-grid button:enabled").evaluateAll(
      cells => cells.every(cell => cell.offsetWidth >= 44 && cell.offsetHeight >= 44)
    ));
    await fit();
    await p.tap(".matrix-toggle");
    await p.waitForSelector("#impact-grid.labelled");
    await fit();
    await p.tap("#impact-grid td button:enabled >> nth=0");
    await p.waitForSelector(".ip-results");
    await followNavigation(p, 'header nav a[href="#notices"]', "tap");
    await p.fill("#notice-finder", "lovebonito");
    await p.waitForSelector("#notice-matches a");
    await fit();
    await p.goto(base + "#data");
    await p.waitForSelector(".data-scroll");
    await fit();
    if (width <= 600) {
      await field("listed");
      await p.selectOption("#visible-field", "sector");
      await field("sector");
      await p.selectOption("#visible-field", "listed");
      await field("listed");
      for (const key of ["basis", "sector", "people", "scope", "sources"]) {
        await p.tap("#dright");
        await field(key);
      }
      await p.tap("#dleft");
      await field("scope");
      await p.tap('[data-by="scope"]');
      await field("scope");
      await p.locator(".data-link").first().tap();
      await p.locator('.sg-crumbs a[href*="#data"]').tap();
      await p.waitForSelector(".data-scroll");
      await field("scope");
    }
    await p.tap("#dcolumns");
    await p.waitForSelector("#column-picker[open]");
    const done = await p.locator("#ddone").boundingBox();
    assert(done.y >= 0 && done.y + done.height <= height);
    await p.tap('#column-picker input[value="title"]');
    await p.tap("#ddone");
    assert(await p.locator("#column-picker").isHidden());
    if (width <= 600) {
      await p
        .locator(".data-scroll")
        .evaluate((el) => (el.scrollLeft = el.scrollWidth));
      await field("title");
      assert(
        await p
          .locator("td.d-title")
          .evaluateAll((els) =>
            els.every((el) => el.scrollWidth <= el.clientWidth + 1),
          ),
      );
    }
    await p.tap("#dcolumns");
    await p.tap("#ddefault");
    await p.keyboard.press("Escape");
    await p.waitForSelector("#column-picker", { state: "hidden" });
    if (width <= 600) await field("listed");
    await p.tap("#dnext");
    assert.match(await p.innerText("#dpage"), /^Page 2 /);
    await fit();
    assert.deepEqual(errors, []);
    console.log(
      "Passed touch checks",
      browser.browserType().name(),
      width,
      height,
    );
  } finally {
    await p.close();
  }
}
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch(
    engine === chromium && process.env.BROWSER_CHANNEL !== "chromium"
      ? { channel: "chrome" }
      : {},
  );
  try {
    for (const [w, h] of [
      [320, 640],
      [390, 844],
      [844, 390],
    ])
      await check(browser, w, h);
  } finally {
    await browser.close();
  }
}

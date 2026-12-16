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
    await p.waitForSelector(".day", { state: "attached" });
    await p.evaluate(() => document.fonts.ready);
    if (
      ["2026-12-14.15", "2026-12-16.1", "2026-12-16.2"].includes(
        release.version,
      )
    ) {
      for (const [id, copy] of [
        ["SG-0003", "April 2022"],
        ["SG-0004", "before 1 August 2026"],
      ]) {
        const a = p.locator(`.followups a[href^="#${id}"]`);
        assert((await a.innerText()).includes(copy));
        await a.locator("img").evaluate((el) => el.decode());
        await a.tap();
        await p.locator(".return").tap();
        await p.waitForSelector(".followups a:focus");
        assert.match(p.url(), /days=7/);
      }
    }
    await p.tap('[data-h="28"]');
    if (width <= 760) {
      assert(await p.isHidden("#chart"));
      await p.tap("#trend");
      await p.waitForSelector("#chart");
      const first = await p
        .locator("#choose-date option")
        .nth(1)
        .getAttribute("value");
      await p.selectOption("#choose-date", first);
      await p.tap("#clear");
    }
    assert(
      await p
        .locator(".day span:visible")
        .evaluateAll((els) => els.filter((e) => e.textContent).length >= 5),
    );
    if (await p.locator(".day:enabled").count()) {
      const bar = p.locator(".day:enabled").last();
      const total = Number(await bar.locator("b").textContent());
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
    await p.tap(".history-coverage summary");
    await fit();
    const headings = p.locator(".history-grid thead th:not(:last-child)");
    assert(
      await headings.evaluateAll((nodes) =>
        nodes.every((node) => {
          const range = document.createRange();
          range.selectNodeContents(node);
          return (
            range.getClientRects().length === 1 &&
            node.scrollWidth <= node.clientWidth + 1
          );
        }),
      ),
    );
    const target = p.locator('.history-grid [data-mode="pdpc"]').first();
    const expected = Number(await target.innerText());
    await target.tap();
    await p.waitForFunction(
      () => document.querySelector("#basis")?.value === "pdpc",
    );
    assert.equal(
      await p.locator("#rows .item").count(),
      Math.min(expected, 25),
    );
    assert.equal(
      await p.locator("#rows").getAttribute("data-total"),
      String(expected),
    );
    await fit();
    await p.goto(base + "#patterns?days=90");
    await p.waitForSelector("#chart");
    if (await p.locator(".weeks a").count()) {
      assert(
        await p
          .locator(".weeks a")
          .evaluateAll((els) =>
            els.every((el) => el.offsetWidth >= 28 && el.offsetHeight >= 28),
          ),
      );
      await p.locator(".weeks a").first().tap();
      await p.waitForSelector("#clear:visible");
      await fit();
    }
    await p.goto(base + "#impact");
    await p.tap(".matrix-toggle");
    await p.waitForSelector("#impact-grid.labelled");
    await fit();
    await p.tap("#impact-grid td button:enabled >> nth=0");
    await p.waitForSelector(".ip-results");
    await p.goto(base + "#notices");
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
      await p.locator(".return").tap();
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

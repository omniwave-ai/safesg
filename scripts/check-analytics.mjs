import { chromium } from "playwright";
import fs from "node:fs";
import assert from "node:assert/strict";
// Full built pages served on the production origin inside a routed browser.
// No Google events, form submissions or source requests leave this test.
const origin = "https://breaches.01-digital.com";
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const width of [390, 1440]) {
    const context = await browser.newContext({
      viewport: { width, height: 844 },
      serviceWorkers: "block",
    });
    const p = await context.newPage(),
      events = [],
      tags = [],
      errors = [];
    p.setDefaultTimeout(6500);
    p.on("pageerror", (e) => errors.push(e.message));
    await context.exposeFunction("recordEvent", (...args) => events.push(args));
    await context.route("**/*", async (route) => {
      const req = route.request(),
        u = new URL(req.url());
      if (u.hostname === "www.googletagmanager.com") {
        tags.push(u.searchParams.get("id"));
        return route.fulfill({
          contentType: "application/javascript",
          body: "for(const entry of dataLayer) recordEvent(...entry);dataLayer.push=(entry)=>recordEvent(...entry);",
        });
      }
      if (u.origin !== origin) return route.abort();
      if (u.pathname === "/alerts/status")
        return route.fulfill({ json: { enabled: true } });
      if (u.pathname === "/alerts/subscribe") {
        assert.equal(req.method(), "POST");
        const fields = new URLSearchParams(req.postData());
        assert.equal(fields.get("consent"), "alerts-v1");
        assert.equal(fields.get("email"), "private@example.invalid");
        return route.fulfill({ status: 202, json: { status: "received" } });
      }
      if (u.pathname === "/quarterly/subscribe")
        return route.fulfill({ status: 202, json: { status: "received" } });
      if (req.method() !== "GET") return route.abort();
      let path = "dist" + (u.pathname === "/" ? "/index.html" : u.pathname);
      if (!fs.existsSync(path) || fs.statSync(path).isDirectory())
        path += ".html";
      if (!fs.existsSync(path)) return route.abort();
      return route.fulfill({ path });
    });
    await p.goto(origin + "/?q=private");
    await p.waitForSelector(
      ".timeline-heading + .switch .period[aria-pressed=true]",
    );
    const consent = p.locator(".sg-consent input");
    assert.equal(await consent.isChecked(), false);
    assert.equal((await p.locator(".sg-nav-alert").textContent()).trim(), "Get alerts");
    assert.equal(await p.locator(".credit a[href='https://01-digital.com/']").count(), 1);
    assert.equal(await p.locator(".sg-alert").count(), 2);
    assert.equal(await p.innerText(".sg-mail-strip strong"), "Singapore breach alerts");
    const menu = p.locator("header .sg-menu > summary");
    const research = p.locator("header nav summary").filter({ hasText: "Research" });
    if (width === 390) await menu.press("Enter");
    await research.press("Enter");
    await p.keyboard.press("Escape");
    assert(await research.evaluate(el => el === document.activeElement && !el.parentElement.open));
    if (width === 390) {
      await p.keyboard.press("Escape");
      assert(await menu.evaluate(el => el === document.activeElement && !el.parentElement.open));
    }
    await p.locator(".sg-consent summary").click();
    assert.equal(await consent.isChecked(), false);
    assert.deepEqual(tags, []);
    await consent.check();
    const expectEvent = async (name) => {
      for (let i = 0; i < 60; i++) {
        if (events.some((e) => e[1] === name)) return;
        await p.waitForTimeout(75);
      }
      throw Error("Missing " + name + JSON.stringify(events));
    };
    await expectEvent("page_view");
    await p.click(".sg-nav-alert");
    await p.fill("#alert-email", "private@example.invalid");
    await p.click(".sg-mail button[type=submit]");
    await expectEvent("alert_request");
    await p.keyboard.press("Escape");
    assert(await p.isHidden(".sg-mail"));
    assert(
      await p
        .locator(".sg-nav-alert")
        .evaluate((el) => el === document.activeElement),
    );
    await p.fill("#q", "Love, Bonito");
    await p.click('#rows .item[href*="SG-3225"]');
    await expectEvent("search_result_open");
    await p.waitForSelector(".story-intro");
    assert.equal(await p.innerText(".sg-mail-strip strong"), "Know when the next breach happens");
    await p.click(".sg-signup-alert");
    assert.equal(await p.inputValue('.sg-mail [name="source"]'), "Footer");
    await p.keyboard.press("Escape");
    assert(await p.locator(".sg-signup-alert:focus").count());
    await p.evaluate(() =>
      document.addEventListener("click", (e) => e.preventDefault(), {
        once: true,
        capture: true,
      }),
    );
    await p
      .locator(
        'a[data-source]:visible, [id^="source-"] > a[target="_blank"]:visible',
      )
      .first()
      .click();
    await expectEvent("source_open");
    await p.goto(origin + "/quarterly");
    await p.fill("#reader-email", "private@example.com");
    await p.click("#signup button");
    await expectEvent("quarterly_request");
    assert.deepEqual(tags, ["G-RFRGNKGRE7", "G-RFRGNKGRE7"]);
    const measured = events.filter((e) => e[0] === "event");
    assert.deepEqual(
      measured.map((e) => e[1]),
      [
        "page_view",
        "alert_request",
        "search_result_open",
        "page_view",
        "source_open",
        "page_view",
        "quarterly_request",
      ],
    );
    assert.doesNotMatch(
      JSON.stringify(measured),
      /private|Bonito|@|3225|example.com/i,
    );
    await consent.uncheck();
    await p.reload();
    assert.equal(await consent.isChecked(), false);
    assert.equal(tags.length, 2);
    assert.deepEqual(errors, []);
    console.log(
      "PASS",
      width,
      "consent, views, search result, source, mock Quarterly request, revocation",
    );
    await context.close();
  }
} finally {
  await browser.close();
}

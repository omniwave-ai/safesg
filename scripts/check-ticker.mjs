// Deterministic Singapore midnight, edition updates and keyboard/touch behaviour.
// Keep the public site, subscription endpoints and analytics out of this test.
import { chromium, webkit } from "playwright";
import fs from "node:fs";
import assert from "node:assert/strict";
import { release, records, health } from "./load.mjs";
import { recentEvents } from "../src/ticker.js";
import { scanIntervalHours } from "../src/scanner.js";

const base = "https://safesg.test";
const local = "2026-12-30";
const time = (day, at = "12:00:00") => new Date(day + "T" + at + "+08:00");
const fixture = recentEvents(records, local);
const snapshot = JSON.parse(fs.readFileSync("dist/recent-events.json"));
const errors = [];
async function journey(browser, width, reduced) {
  const mobile = width <= 760;
  const p = await browser.newPage({
    viewport: { width, height: 900 },
    hasTouch: mobile,
    isMobile: mobile,
    timezoneId: "Asia/Singapore",
    reducedMotion: reduced ? "reduce" : "no-preference",
  });
  p.setDefaultTimeout(5000);
  p.on("pageerror", (e) => errors.push(String(e)));
  let edition = release.version,
    items = snapshot.items;
  await p.route("**/*", (r) => {
    const url = new URL(r.request().url());
    if (url.origin !== base) return r.abort();
    if (url.pathname === "/status.json")
      return r.fulfill({
        json: {
          site: "SafeSG",
          edition,
          scan: {
            ...health,
            cycle_ok: true,
            interval_hours: scanIntervalHours,
            completed: time("2026-12-31").toISOString(),
          },
        },
      });
    if (url.pathname === "/recent-events.json")
      return r.fulfill({ json: { edition, items } });
    const file = "dist" + (url.pathname === "/" ? "/index" : url.pathname);
    return r.fulfill({
      path: fs.existsSync(file + ".html") ? file + ".html" : file,
    });
  });
  const tick = p.locator(".recent-ticker"),
    active = tick.locator("a[aria-hidden=false]");
  const action = async (sel) =>
    mobile ? p.locator(sel).tap() : p.locator(sel).click();
  const fit = async () =>
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      "overflow at " + width + " " + p.url(),
    );
  const position = () =>
    p.locator("#q").evaluate((x) => x.getBoundingClientRect().top + scrollY);
  await p.clock.install({ time: time(local, "11:59:50") });
  await p.clock.pauseAt(time(local));
  await p.goto(base);
  await p.waitForSelector("#rows .item");
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(120);
  await fit();
  assert.equal(await tick.locator("a").count(), fixture.length);
  const first = await position();
  const current = () => active.getAttribute("href");
  const path = (i) => fixture[i].id ? "/incidents/" + fixture[i].id : fixture[i].source;
  assert.equal(await current(), path(0));
  assert.equal(await tick.locator("a[tabindex='0']").count(), 1);
  assert.equal(await tick.locator("button, small, .ticker-controls").count(), 0);
  assert.equal(await tick.getByRole("link").count(), 1);
  await p.clock.runFor(7990);
  assert.equal(await current(), path(0));
  await p.clock.runFor(100);
  assert.equal(await current(), path(reduced ? 0 : 1));
  // The emulation command can resolve before media listeners have run.
  // Observe the actual change with the page clock still frozen.
  async function changeMotion(reduce) {
    await p.evaluate((expected) => {
      const media = matchMedia("(prefers-reduced-motion: reduce)");
      if (media.matches === expected) throw Error("Expected a motion transition");
      window.motionChanged = false;
      media.addEventListener("change", (e) => {
        window.motionChanged = e.matches === expected;
      }, { once: true });
    }, reduce);
    await p.emulateMedia({ reducedMotion: reduce ? "reduce" : "no-preference" });
    const deadline = Date.now() + 5000;
    while (!(await p.evaluate(() => window.motionChanged))) {
      assert(Date.now() < deadline, "Missing motion change at " + width);
      await p.waitForTimeout(25);
    }
  }
  if (reduced) {
    await changeMotion(false);
    await p.clock.runFor(8100);
    assert.equal(await current(), path(1));
  }
  if (!mobile) {
    await tick.hover();
    await p.clock.runFor(9000);
    assert.equal(await current(), path(1));
    await p.mouse.move(0, 0);
  }
  await active.focus();
  await p.clock.runFor(9000);
  assert.equal(await current(), path(1));
  await active.blur();
  for (let i = 2; i <= fixture.length + 1; i++) {
    await p.clock.fastForward(8050);
    assert.equal(await current(), path(i % fixture.length));
    assert.equal(await tick.getByRole("link").count(), 1);
    assert.equal(await position(), first);
    await fit();
  }
  await changeMotion(true);
  await p.clock.runFor(9000);
  assert.equal(await current(), path(1));
  await p.fill("#q", "Singapore Pools");
  assert(await tick.isHidden());
  await action("[data-feed=updates]");
  assert.equal(await p.inputValue(".follow-search"), "Singapore Pools");
  assert.match(await p.locator(".dispatch:visible").first().innerText(), /SMS/);
  await p.fill(".follow-search", "No matching organisation 2099");
  assert.equal(await p.locator(".dispatch:visible").count(), 0);
  assert.match(await p.innerText(".follow-count"), /No matching/);
  await p.fill(".follow-search", "MyRepublic");
  assert((await p.locator(".dispatch:visible").count()) > 0);
  assert.match(
    await p.locator(".dispatch:visible").first().innerText(),
    /18,450/,
  );
  await action("[data-feed=new]");
  assert.equal(await p.inputValue("#q"), "MyRepublic");
  await p.fill("#q", "");
  await p.reload();
  await p.waitForSelector("#rows .item");
  await p.clock.fastForward(
    time("2026-12-31") - (await p.evaluate(() => Date.now())),
  );
  assert.equal(
    await tick.locator("a").count(),
    recentEvents(records, "2026-12-31").length,
  );
  await p.waitForFunction(() => window.safeSGEdition);
  edition = "2026-12-31.test";
  items = [
    { id: "SG-0083", title: "Test edition", type: "Update", day: "2026-12-31" },
  ];
  const fetched = p.waitForResponse(base + "/recent-events.json");
  await p.clock.fastForward(61000);
  await fetched;
  await p.waitForSelector(".ticker-slides a:only-child");
  assert.match(await active.innerText(), /Test edition/);
  assert.equal(await tick.locator("button").count(), 0);
  await p.clock.fastForward(
    time("2027-01-03") - (await p.evaluate(() => Date.now())),
  );
  assert(await tick.isHidden());
  assert(await p.isVisible("[data-feed=updates]"));
  await fit();
  await p.close();
  console.log(
    browser.browserType().name(),
    width,
    reduced ? "reduced" : "automatic",
    "passed",
  );
}
for (const engine of [chromium, webkit]) {
  const b = await engine.launch();
  try {
    for (const width of [390, 1366, 320, 760, 761])
      await journey(b, width, width === 320 || width === 760);
  } finally {
    await b.close();
  }
}
assert.deepEqual(errors, []);

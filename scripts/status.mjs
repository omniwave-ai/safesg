// Use an isolated test origin. No external requests or collector access.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs";
import { health as snapshot } from "./load.mjs";
import { scannerFooter, scanIntervalHours } from "../src/scanner.js";
const health = { ...snapshot, interval_hours: scanIntervalHours };
const b = await chromium.launch(
  process.env.BROWSER_CHANNEL === "chromium" ? {} : { channel: "chrome" },
);
const file = fs.readFileSync("dist/index.html", "utf8");
const clock = file.match(/<script id="scan-clock">([\s\S]*?)<\/script>/)[1];
const css = fs.readFileSync("dist/style.css", "utf8");
const complete = {
  ...health,
  cycle_ok: true,
  checks: health.checks.map((c) => ({
    ...c,
    ok: true,
    checked: health.completed,
  })),
};
const start = Date.parse(complete.completed);
try {
  for (const javaScriptEnabled of [true, false]) {
    const p = await b.newPage({
      viewport: { width: 320, height: 720 },
      javaScriptEnabled,
    });
    p.setDefaultTimeout(3500);
    const errors = [];
    p.on("pageerror", (err) => errors.push(err.message));
    let result = true,
      scan = complete,
      requests = 0,
      body = file;
    await p.route("**/*", async (route) => {
      const u = new URL(route.request().url());
      if (u.origin !== "https://safesg.test") {
        errors.push(u.origin);
        return route.abort();
      }
      if (u.pathname === "/status.json") {
        requests++;
        return route.fulfill({
          status: result ? 200 : 503,
          json: result ? { site: "SafeSG", scan } : {},
        });
      }
      // Before freezing an edition the catalogue uses the root exports.
      if (
        u.pathname === "/incidents.json" ||
        u.pathname === "/publications.json" ||
        u.pathname.startsWith("/releases/")
      )
        return route.fulfill({ path: "dist" + u.pathname });
      if (u.pathname.startsWith("/marks/") || u.pathname.startsWith("/ui/"))
        return route.fulfill({ path: "dist" + u.pathname });
      if (u.pathname !== "/") errors.push(u.pathname);
      return route.fulfill({ contentType: "text/html", body });
    });
    if (javaScriptEnabled) await p.clock.install({ time: new Date(start) });
    await p.goto("https://safesg.test/");
    const status = p.locator(".site-status");
    if (javaScriptEnabled) {
      const wait = (state) =>
        p.waitForSelector('.site-status[data-state="' + state + '"]');
      await wait("online");
      assert.equal(await status.innerText(), "Scanner online");
      assert.match(await p.locator(".scan-info").innerText(), /Last scan/);
      result = false;
      await p.clock.fastForward(60001);
      await wait("offline");
      assert.equal(await status.innerText(), "Status unavailable");
      result = true;
      await p.context().setOffline(true);
      await p.waitForFunction(
        () => document.querySelector(".site-status").textContent === "Offline",
      );
      await p.context().setOffline(false);
      await wait("online");
      assert(requests >= 3);
      await p.clock.fastForward(2 * health.interval_hours * 3600000);
      await wait("warning");
      assert.equal(await p.locator(".scan-warning").count(), 0);
      assert.equal(await status.innerText(), "Scan delayed");
      const latest = new Date(start + 2 * health.interval_hours * 3600000).toISOString();
      scan = {
        ...complete,
        completed: new Date(Date.parse(latest) - 60000).toISOString(),
        cycle_ok: false,
      };
      await p.clock.fastForward(60001);
      await p.waitForFunction(() => document.querySelector(".site-status").textContent === "Verification incomplete");
      await wait("warning");
      assert.match(await p.locator(".scan-result").innerText(), /Sources/);
      assert.equal(await p.locator(".check-bars .miss").count(), 0);
      assert.doesNotMatch(
        await p.locator("body").innerText(),
        /Incomplete scan|Check sources|checks passed|verification checks need follow-up/,
      );
      await p.locator(".scan-result").click();
      await p.waitForSelector("#health summary");
      assert.match(
        await p.locator("#health").innerText(),
        /verification checks need follow-up/,
      );
      scan = {
        ...complete,
        completed: latest,
        cycle_ok: false,
        checks: complete.checks.map((c, i) => (i ? c : { ...c, ok: false })),
      };
      await p.clock.fastForward(60001);
      await p.waitForFunction(
        () =>
          document.querySelector(".site-status").textContent ===
          "Some sources unavailable",
      );
      assert.equal(await p.locator(".check-bars .miss").count(), 1);
      assert.equal(
        await p.locator("footer time").getAttribute("datetime"),
        latest,
      );
      assert.equal(await p.locator(".scan-warning").count(), 0);
      assert.match(
        await p.locator("#health").innerText(),
        /Some sources could not be checked/,
      );
      await p.locator("#health summary").click();
      assert.match(await p.locator("#health").innerText(), /Failed/);
      scan = {
        ...complete,
        completed: new Date(Date.parse(latest) + 60000).toISOString(),
      };
      await p.clock.fastForward(60001);
      await wait("online");
      assert.equal(await p.locator(".check-bars .miss").count(), 0);
      assert(await p.locator("#health details[open]").isVisible());
      assert.doesNotMatch(
        await p.locator("#health").innerText(),
        /Failed|last full scan was over|verification checks need follow-up|Some sources could not be checked/,
      );
      assert.equal(
        await p.locator("footer time").getAttribute("datetime"),
        scan.completed,
      );
      for (const bad of [complete, null, {}]) {
        scan = bad;
        await p.clock.fastForward(60001);
        await wait("offline");
        assert.equal(await status.innerText(), "Status unavailable");
        assert.equal(
          await p.locator("footer time").getAttribute("datetime"),
          new Date(Date.parse(latest) + 60000).toISOString(),
        );
      }
      result = false;
    } else {
      assert.equal(requests, 0);
      assert.equal(await status.innerText(), "Status unavailable");
      assert(await p.locator(".scan-limit").isVisible());
    }
    for (const data of [
      complete,
      { ...complete, cycle_ok: false },
      { ...complete, cycle_ok: false, checks: [{ ok: false, checked: null }] },
      null,
    ]) {
      body = `<!doctype html><style>${css}</style>${scannerFooter(data)}<script>${clock}</script>`;
      await p.reload();
      const footer = await p.locator("footer").innerText();
      if (!data) assert.match(footer, /Scan time unavailable/);
      else if (!data.cycle_ok && !javaScriptEnabled) {
        assert.match(footer, /Sources/);
        assert.doesNotMatch(footer, /Incomplete scan|checks passed/);
        if (!data.checks[0].ok)
          assert.match(footer, /Some sources unavailable/);
      } else if (!javaScriptEnabled) assert.match(footer, /checks passed/);
      if (javaScriptEnabled) assert.doesNotMatch(footer, /Older scan/);
      assert.equal(
        await p.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        ),
        0,
      );
    }
    assert.deepEqual(errors, []);
    await p.close();
  }
  console.log(
    "Website reachability, disconnect, recovery, scan age, incomplete scans, missing timestamps and no-script fallback passed.",
  );
} finally {
  await b.close();
}

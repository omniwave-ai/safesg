// Use an isolated test origin. No external requests or collector access.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs";
import { health } from "./load.mjs";
import { scannerFooter, scanWarning } from "../src/scanner.js";
const b = await chromium.launch(
  process.env.BROWSER_CHANNEL === "chromium" ? {} : { channel: "chrome" },
);
const file = fs.readFileSync("dist/index.html", "utf8");
const clock = fs.readFileSync("src/scan-clock.js", "utf8");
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
          json: result ? { site: "SafeSG" } : {},
        });
      }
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
      result = false;
      await p.clock.fastForward(60001);
      await wait("offline");
      assert.equal(await status.innerText(), "Site unreachable");
      result = true;
      await p.context().setOffline(true);
      await p.waitForFunction(
        () => document.querySelector(".site-status").textContent === "Offline",
      );
      await p.context().setOffline(false);
      await wait("online");
      assert(requests >= 3);
      await p.clock.fastForward(2 * health.interval_hours * 3600000);
      assert(await p.locator("footer .scan-age").isVisible());
      assert(await p.locator(".intro .scan-warning").isVisible());
      assert.equal(await status.innerText(), "Site online");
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
      body = `<!doctype html><style>${css}</style><main>${scanWarning(data)}</main>${scannerFooter(data)}<script>${clock}</script>`;
      await p.reload();
      const footer = await p.locator("footer").innerText();
      if (!data) assert.match(footer, /Scan time unavailable/);
      else if (!data.cycle_ok) assert.match(footer, /Incomplete scan/);
      else assert.match(footer, /checks passed/);
      if (javaScriptEnabled && data) assert.match(footer, /Older scan/);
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

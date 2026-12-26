// From the register root, run node scripts/weekly-mobile.mjs.
// Synthetic page loads only. Compare with Search Console field data separately.
import fs from "node:fs";
import { chromium, devices } from "playwright";

const origin = "https://breaches.01-digital.com";
const pages = {
  "/": ".timeline-heading + .switch .period[aria-pressed=true]",
  "/incidents/SG-3225": ".market-summary",
  "/impact": "#impact-grid",
  "/quarterly": "#signup",
};
const profile = {
  device: "Pixel 7",
  cpuSlowdown: 4,
  latencyMs: 100,
  downloadKbps: 4000,
  uploadKbps: 1000,
  settleMs: 1800,
  runs: 3,
  cache: "fresh context per navigation",
};
const directory = ".local/launch/performance";
fs.mkdirSync(directory, { recursive: true });
const checked = new Date().toISOString();
const file = directory + "/" + checked.replaceAll(":", "-") + ".json";
const report = { checked, origin, profile, pages: {}, findings: [] };
const browser = await chromium.launch({ channel: "chrome" });
report.chrome = browser.version();

async function sample(path, selector) {
  const context = await browser.newContext({
    ...devices[profile.device],
    serviceWorkers: "block",
  });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(25000);
    const client = await context.newCDPSession(page);
    await client.send("Network.enable");
    await client.send("Network.setCacheDisabled", { cacheDisabled: true });
    await client.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: profile.latencyMs,
      downloadThroughput: (profile.downloadKbps * 1000) / 8,
      uploadThroughput: (profile.uploadKbps * 1000) / 8,
    });
    await client.send("Emulation.setCPUThrottlingRate", {
      rate: profile.cpuSlowdown,
    });
    let bytes = 0;
    client.on("Network.loadingFinished", (e) => {
      bytes += e.encodedDataLength;
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("response", (r) => {
      if (r.status() >= 400 && new URL(r.url()).origin === origin)
        errors.push(r.status() + " " + new URL(r.url()).pathname);
    });
    await page.addInitScript(() => {
      let lcp,
        cls = 0,
        start = -Infinity,
        previous = -Infinity,
        windowSum = 0;
      const paint = (entries) => {
        for (const e of entries) lcp = e.startTime;
      };
      const shift = (entries) => {
        for (const e of entries) {
          if (e.hadRecentInput) continue;
          if (e.startTime - previous >= 1000 || e.startTime - start >= 5000) {
            start = e.startTime;
            windowSum = 0;
          }
          previous = e.startTime;
          windowSum += e.value;
          cls = Math.max(cls, windowSum);
        }
      };
      const observers = [];
      for (const [type, read] of [
        ["largest-contentful-paint", paint],
        ["layout-shift", shift],
      ]) {
        const observer = new PerformanceObserver((list) =>
          read(list.getEntries()),
        );
        observer.observe({ type, buffered: true });
        observers.push(() => read(observer.takeRecords()));
      }
      window.readLoadMetrics = () => {
        observers.forEach((flush) => flush());
        const nav = performance.getEntriesByType("navigation")[0];
        return {
          ttfbMs: Math.round(nav.responseStart),
          fcpMs: Math.round(
            performance.getEntriesByName("first-contentful-paint")[0]
              ?.startTime,
          ),
          lcpMs: Math.round(lcp),
          cls: Number(cls.toFixed(4)),
          overflowPx: Math.max(
            0,
            document.documentElement.scrollWidth - innerWidth,
          ),
        };
      };
    });
    const response = await page.goto(origin + path);
    if (response.status() !== 200 || page.url().split("#")[0] !== origin + path)
      throw Error(
        "Unexpected navigation " + response.status() + " " + page.url(),
      );
    await page.waitForSelector(selector);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(profile.settleMs);
    const metrics = await page.evaluate(() => window.readLoadMetrics());
    if (!(
      metrics.fcpMs > 0 &&
      metrics.lcpMs > 0 &&
      metrics.ttfbMs > 0 &&
      bytes > 0
    ))
      throw Error("Missing timing or transfer data");
    return { ...metrics, transferKiB: Math.round(bytes / 1024), errors };
  } finally {
    await context.close();
  }
}

try {
  for (const path of Object.keys(pages)) report.pages[path] = { runs: [] };
  for (let i = 0; i < profile.runs; i++)
    for (const [path, selector] of Object.entries(pages)) {
      try {
        const values = await sample(path, selector);
        report.pages[path].runs.push(values);
        if (values.overflowPx || values.errors.length)
          report.findings.push(
            path + " run " + (i + 1) + " has overflow or page errors",
          );
        console.log(path, JSON.stringify(values));
      } catch (e) {
        report.findings.push(
          path + " run " + (i + 1) + ": " + e.message.slice(0, 300),
        );
      }
    }
  for (const [path, page] of Object.entries(report.pages)) {
    if (page.runs.length !== profile.runs) continue;
    page.median = {};
    for (const key of ["ttfbMs", "fcpMs", "lcpMs", "cls", "transferKiB"]) {
      page.median[key] = page.runs.map((v) => v[key]).sort((a, b) => a - b)[
        Math.floor(profile.runs / 2)
      ];
    }
    // Internal investigation thresholds, not a field Core Web Vitals assessment.
    if (page.median.lcpMs > 2500)
      report.findings.push(path + " median LCP exceeds 2500 ms");
    if (page.median.cls > 0.1)
      report.findings.push(path + " median CLS exceeds 0.10");
  }
} finally {
  fs.writeFileSync(file, JSON.stringify(report, null, 2) + "\n", {
    flag: "wx",
  });
  console.log(file);
  await browser.close();
}
if (report.findings.length) {
  console.error(report.findings);
  process.exitCode = 1;
}

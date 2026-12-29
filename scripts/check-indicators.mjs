// Check what readers see, including the interactive Patterns view and the CSV.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import data from "../data/indicators.json" with { type: "json" };
import { analysis } from "../src/analysis.js";
import { localFinding } from "../src/patterns.js";
import { origin } from "../src/pages.js";
const live = process.argv.includes("--live");
const url = (key) =>
  live ? origin + key : pathToFileURL("dist/" + key + ".html").href;
const { records, release } = JSON.parse(fs.readFileSync("dist/incidents.json"));
const n = (x) => x.toLocaleString("en-SG");
const expected = [
  n(Object.values(data.cve.values).at(-1)),
  n(Object.values(data.kev.values).at(-1)),
  n(Object.values(data.apwg.at(-1).months).at(-1)),
  data.dbir.at(-1).thirdParty + "%",
];
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
  });
  p.setDefaultTimeout(12000);
  const errors = [];
  p.on("pageerror", (err) => errors.push(err.message));
  await p.goto(url("patterns"), { waitUntil: "commit" });
  await p.waitForSelector(".sg-context");
  const lead = localFinding(records, release).match(/<h2>(.*?)<\/h2>/)?.[1];
  if (lead) assert.equal(await p.locator(".sg-finding h2").innerText(), lead);
  assert(
    (await p.locator(".chart-source").innerText()).includes(release.version),
  );
  assert((await p.locator(".sg-context").innerText()).includes(expected[2]));
  assert.deepEqual(
    await p.locator(".sg-context td").allTextContents(),
    ["phishing", "ransomware"].flatMap((k) =>
      data.csa.years.slice(-2).map((y) => n(y[k])),
    ),
  );
  await p.locator(".sg-context a[href*='global-indicators']").click();
  await p.waitForSelector(".gi-series");
  assert.deepEqual(
    await p.locator(".gi-series strong").allTextContents(),
    expected,
  );
  assert(
    (await p.locator(".gi-note").innerText()).includes(n(data.vcdb.distinct)),
  );
  const [file] = await Promise.all([
    p.waitForEvent("download"),
    p.locator(".gi-meta a").click(),
  ]);
  assert(
    fs
      .readFileSync(await file.path())
      .equals(fs.readFileSync("dist/global-indicators.csv")),
    "CSV differs from build",
  );
  await p.goto(url("analysis"));
  await p.locator(".analysis-feature h2 a").first().click();
  assert.equal(await p.locator("main h1").innerText(), analysis[0].title);
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify({
      live,
      edition: release.version,
      lead,
      expected,
      csv: "matched",
      article: p.url(),
    }),
  );
} finally {
  await browser.close();
}

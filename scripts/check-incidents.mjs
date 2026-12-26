import { chromium } from "playwright";
import { records } from "./load.mjs";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
const browser = await chromium.launch();
const failures = [];
try {
  await Promise.all(
    [320, 390, 1280].map(async (width) => {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      page.on("pageerror", (e) => failures.push(e.message));
      await page.route("https://**/*", (r) => r.abort());
      for (const { id, sources } of records) {
        await page.goto(pathToFileURL("dist/incidents/" + id + ".html").href);
        await page.locator(".case-cover .story-plate img").evaluate((img) => img.decode(), undefined, { timeout: 4000 });
        const issues = await page.evaluate((count) => {
          const problems = [];
          if (!document.querySelector(".case-notes .cite"))
            problems.push("missing context");
          const art = document.querySelector(".case-cover .story-plate img");
          if (!art?.naturalWidth) problems.push("missing cover");
          if (art?.getBoundingClientRect().width) {
            const image = art.getBoundingClientRect();
            for (const el of document.querySelectorAll(
              ".case-cover h1,.case-cover .lead,.case-cover .identity > *,.case-cover .audience",
            )) {
              const rect = el.getBoundingClientRect();
              if (
                rect.right > image.left &&
                rect.bottom > image.top &&
                rect.top < image.bottom
              )
                problems.push("cover overlap");
            }
          }
          const check = () => {
            if (document.documentElement.scrollWidth > innerWidth + 1)
              problems.push("page overflow");
            for (const el of document.querySelectorAll(
              ".case-cover,.case-cover h1,.customer-chart,.milestone,.case-notes,#record-evidence li,.research-detail,.revisions,.ip-card",
            )) {
              if (el.clientWidth && el.scrollWidth > el.clientWidth + 2)
                problems.push(el.className + " overflow");
            }
          };
          check();
          const refs = document.querySelectorAll(".detail .cite");
          const rows = document.querySelectorAll("#record-evidence li");
          if (rows.length !== count) problems.push("sources");
          for (const a of refs)
            if (
              document.querySelector("#source-" + a.dataset.source + " a")
                ?.href !== a.href
            )
              problems.push("reference");
          for (const d of document.querySelectorAll(".detail details"))
            d.open = true;
          check();
          refs[0]?.click();
          if (document.activeElement.id !== "source-" + refs[0]?.dataset.source)
            problems.push("focus");
          return [...new Set(problems)];
        }, sources.length);
        if (issues.length) failures.push([id, width, issues]);
      }
      console.log(width, records.length, "pages checked");
    }),
  );
  console.log(failures.slice(0, 20));
  assert.equal(failures.length, 0);
} finally {
  await browser.close();
}

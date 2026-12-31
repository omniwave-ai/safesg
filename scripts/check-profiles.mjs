import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import { organisations } from "../src/public-data.js";
import { organisationSlug } from "../src/pages.js";
import { records } from "./load.mjs";
import assert from "node:assert/strict";

const browser = await chromium.launch();
const profiles = organisations(records);
const issues = [];
try {
  await Promise.all(
    [320, 390, 1280].map(async (width) => {
      const page = await browser.newPage({
        viewport: { width, height: 900 },
        reducedMotion: "reduce",
      });
      page.on("pageerror", (err) => issues.push([width, err.message]));
      await page.route("https://**/*", (route) => route.abort());
      for (const [name, rows] of profiles) {
        await page.goto(
          pathToFileURL(
            "dist/organisations/" + organisationSlug(name) + ".html",
          ).href,
        );
        const errors = await page.evaluate(async (count) => {
          await document.fonts.ready;
          const errors = [];
          if (document.documentElement.scrollWidth > innerWidth + 1)
            errors.push("overflow");
          const links = document.querySelectorAll(".response-row > a");
          if (count===1) {
            if (document.querySelector(".response-table")) errors.push("redundant comparison");
            document.querySelector(".events-fold summary")?.click();
            if (!document.querySelector(".history-event")?.offsetHeight) errors.push("missing dates");
          }
          if (links.length !== (count>1 ? count : 0)) errors.push("missing comparison");
          for (const a of links) {
            const target = document.querySelector(a.hash);
            a.click();
            if (!target || target !== document.activeElement)
              errors.push("case focus");
            target?.querySelector(".events-fold summary")?.click();
            if (!target?.querySelector(".history-event")?.offsetHeight)
              errors.push("missing evidence");
          }
          if (document.documentElement.scrollWidth > innerWidth + 1)
            errors.push("expanded overflow");
          return errors;
        }, rows.length);
        if (errors.length) issues.push([name, width, errors]);
      }
      console.log(width, profiles.size, "profiles checked");
    }),
  );
  console.log(issues.slice(0, 15));
  assert.equal(issues.length, 0);
} finally {
  await browser.close();
}

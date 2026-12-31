import { chromium } from "playwright";
import { records } from "./load.mjs";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import reviews from "../src/mark-reviews.json" with { type: "json" };
const initials = Object.values(reviews).flatMap(r => r.incidents);
const failures = [];
const browser = await chromium.launch();
try {
  await Promise.all(
    [320, 390, 1280].map(async (width) => {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      page.on("pageerror", (e) => failures.push(e.message));
      await page.route("https://**/*", (r) => r.abort());
      for (const { id, sources } of records) {
        await page.goto(pathToFileURL("dist/incidents/" + id + ".html").href);
        await page.locator(".case-cover .story-plate img").evaluate((img) => img.decode(), undefined, { timeout: 4000 });
        const issues = await page.evaluate(async ({count, id, initials}) => {
          const problems = [];
          if (!document.querySelector(".case-notes .cite"))
            problems.push("missing context");
          const evidence = document.querySelector("#record-evidence");
          const peers = document.querySelector(".case-comparison");
          if (!peers || !(evidence.compareDocumentPosition(peers) & Node.DOCUMENT_POSITION_FOLLOWING))
            problems.push("missing related incidents after sources");
          if (!document.querySelector("#record-citation .downloads a[download]") ||
              !document.querySelector("#record-citation .copy-link") ||
              !document.querySelector(".research-detail .source-history"))
            problems.push("missing research tools");
          if (document.querySelectorAll("#record-corrections a, footer .correction").length !== 1)
            problems.push("correction count");
          const onward = peers.querySelectorAll(".sg-wider .sg-way");
          if (document.querySelectorAll(".org-link").length !== 1 ||
              document.querySelectorAll('.detail a[href$="/guide.html"]').length !== 1 ||
              document.querySelectorAll(".reader-action").length !== 1 ||
              peers.querySelectorAll("li a").length !== 1) problems.push("reader destinations");
          if (!!document.querySelector('.case-jumps a[href="#case-dates"]') === !!document.querySelector('.notice-evidence.one-date')) problems.push("timeline jump");
          if (onward.length !== 1) problems.push("missing onward links");
          for (const link of onward) {
            const art = link.querySelector(".sg-spot").getBoundingClientRect();
            const text = link.querySelector("div").getBoundingClientRect();
            const arrow = link.querySelector(".sg-arrow").getBoundingClientRect();
            if (art.right > text.left || text.right > arrow.left || link.clientHeight < 44)
              problems.push("misaligned onward link");
          }
          const tools = document.querySelector(".record-tools");
          if (tools.getBoundingClientRect().left !== peers.getBoundingClientRect().left)
            problems.push("related links and tools misaligned");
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
              ".record-tools,.record-citation,.case-cover,.case-cover h1,.customer-chart,.milestone,.case-notes,#record-evidence li,.research-detail,.revisions,.ip-card",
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
          if (document.querySelector('[aria-controls="record-evidence"]') ||
              !(peers.compareDocumentPosition(document.querySelector(".record-tools")) & Node.DOCUMENT_POSITION_FOLLOWING))
            problems.push("unexpected quick navigation");
          const checkMark = async (container, key) => {
            if (!key) return problems.push("missing record ID");
            if (initials.includes(key)) {
              if (!container.querySelector(".brand.initials")?.textContent.trim())
                problems.push("missing initials " + key);
            } else {
              const logo = container.querySelector(".brand.official img");
              if (!logo) return problems.push("missing logo " + key);
              // A lazy peer may be several screens below the mobile viewport.
              logo.loading = "eager";
              try { await logo.decode(); }
              catch { problems.push("broken logo " + key); }
            }
          };
          await checkMark(document.querySelector(".case-cover .identity"), id);
          for (const peer of peers.querySelectorAll("li a"))
            await checkMark(peer, peer.href.match(/SG-\d+/)?.[0]);
          if ([...refs].some(link => link.target !== "_blank" || !link.relList.contains("noopener")))
            problems.push("citation replaces story");
          // Catch a script intercepting the publisher link without opening a real tab.
          const ref = refs[0];
          if (ref) {
            const top = scrollY;
            window.addEventListener("click", event => {
              if (event.defaultPrevented || scrollY !== top) problems.push("citation jump");
              event.preventDefault();
            }, { once: true });
            ref.click();
          }
          return [...new Set(problems)];
        }, {count:sources.length, id, initials});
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

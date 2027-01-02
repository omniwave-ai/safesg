import { followNavigation, chooseRange } from "./navigation-test.mjs";
import { orderRows, brand } from "../src/reading.js";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import fs from "node:fs";
import { records, release, archive, requests, health } from "./load.mjs";
import { prepareHarm } from "./harm-scores.mjs";
import { harmCoverage, harmGroups, scoreLabel } from "../src/harm-label.js";
import { intervals } from "../src/claims.js";
import { esc, select, buckets } from "../src/model.js";
prepareHarm(records);
const file = pathToFileURL("dist/offline.html").href;
const list = (period, mode = "listed") =>
  select(records, release.through, { period, mode });
const b = await chromium.launch(
  process.env.BROWSER_CHANNEL === "chromium" ? {} : { channel: "chrome" },
);
const errors = [];
try {
  const p = await b.newPage();
  p.setDefaultTimeout(3500);
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("request", (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url());
  });
  // Check actual downloads independently of the in-memory export helpers.
  const downloadedIDs = async (selector) => {
    const [download] = await Promise.all([
      p.waitForEvent("download"),
      p.click(selector),
    ]);
    const [header, ...rows] = fs
      .readFileSync(await download.path(), "utf8")
      .trimEnd()
      .split("\r\n");
    assert.match(header, /"edition_record"/);
    assert.match(header, /"view_url"/);
    return rows.map((row) => {
      const id = row.split('"')[1];
      assert.match(id, /^SG-\d+$/);
      assert(
        row.includes("/releases/" + release.version + "/incidents/" + id + '"'),
        id,
      );
      return id;
    });
  };
  // Follow the visible contextual parent. Its destination must carry the
  // original date range, search and selection through the round trip.
  const returnToList = async () => {
    const destination = await p.locator("main a.return").first().evaluate(a => a.href);
    const crumb = p.locator(".sg-crumbs a").filter({ visible: true });
    const index = await crumb.evaluateAll((links, url) => links.findIndex(a => a.href === url), destination);
    assert(index >= 0, "Missing return breadcrumb for " + destination);
    await crumb.nth(index).press("Enter");
  };
  const chooseBasis = async (mode) => {
    if (!(await p.isVisible("#basis"))) await p.click("#filters");
    await p.selectOption("#basis", mode);
    assert.equal(await p.inputValue("#basis"), mode);
    assert.match(p.url(), new RegExp("mode=" + mode));
  };
  const searchMetrics = async () =>
    p.locator(".query input").evaluate((input) => {
      const box = input.getBoundingClientRect(),
        icon = input.parentElement.querySelector("svg").getBoundingClientRect(),
        css = getComputedStyle(input);
      return [
        box.height,
        css.fontSize,
        css.fontWeight,
        css.borderRadius,
        input.placeholder,
        Math.round(
          Math.abs(icon.top + icon.height / 2 - box.top - box.height / 2),
        ),
      ];
    });
  const count = async (n) => {
    assert.equal(await p.locator(".item").count(), Math.min(25, n));
    assert.equal(
      await p.locator("#rows").getAttribute("data-total"),
      String(n),
    );
    assert.equal(await p.isVisible("#rows .show-more"), n > 25);
  };
  const expand = async (selector) =>
    p.locator(selector).evaluate((root) => {
      let batches = 0;
      while (root.querySelector(".show-more:not([hidden])")) {
        if (++batches > Math.ceil(Number(root.dataset.total) / 25))
          throw Error("Unbounded list");
        root.querySelector(".show-more").click();
      }
    });
  const fit = async () =>
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "horizontal overflow at " + p.url(),
    );
  // Compare visible dates and names with the actual records for both timelines.
  const orderedGroups = async (selector, field, mode) => {
    const groups = await p.locator(selector + " details").evaluateAll((nodes) =>
      nodes.map((node) =>
        [...node.querySelectorAll("li")].map((li) => ({
          day: li.querySelector("time:last-of-type").dateTime,
          id: li.querySelector("a").hash.slice(1).split("?")[0],
        })),
      ),
    );
    const rows = new Map(list(0, mode).map((r) => [r.id, r]));
    for (const group of groups) {
      let prior = "9999-12-31";
      for (const { day, id } of group) {
        const r = rows.get(id);
        assert.equal(day, (r[field] ?? r.regulatory?.[field]).slice(0, 10));
        assert(day <= prior, selector + " out of order at " + id);
        prior = day;
      }
    }
    return groups.flat().length;
  };
  // Compare rendered text and gaps across page templates at the same width.
  // Month labels and individual record headings are one level smaller.
  const typography = () =>
    p.evaluate(async () => {
      await document.fonts.ready;
      const style = (node) => {
        const css = getComputedStyle(node);
        return [
          css.fontSize,
          css.lineHeight,
          css.fontWeight,
          css.letterSpacing,
        ];
      };
      const heading = (node) => [
        ...style(node),
        Math.round(
          node.nextElementSibling.getBoundingClientRect().top -
            node.getBoundingClientRect().bottom,
        ),
      ];
      const title = document.querySelector("main h1");
      const sections = [...document.querySelectorAll("main h2 + p")]
        .filter((node) => node.offsetHeight)
        .map((node) => heading(node.previousElementSibling));
      return {
        title: heading(title),
        intro: style(title.nextElementSibling),
        inset: Math.round(title.getBoundingClientRect().left),
        sections,
        spacing: [...document.querySelectorAll("main article > p + h2")].map(
          (node) =>
            Math.round(
              node.getBoundingClientRect().top -
                node.previousElementSibling.getBoundingClientRect().bottom,
            ),
        ),
      };
    });
  let lastTitleSize = 0;
  for (const width of [320, 390, 760, 761, 1024, 1440]) {
    await p.setViewportSize({ width, height: 930 });
    await p.emulateMedia({
      reducedMotion: width === 320 ? "reduce" : "no-preference",
    });
    await p.goto(file + "#impact");
    await p.waitForSelector(".ip-summary");
    const reference = await typography();
    assert(
      parseFloat(reference.title[0]) >= lastTitleSize,
      "title shrank at " + width,
    );
    lastTitleSize = parseFloat(reference.title[0]);
    assert.equal(reference.title.at(-1), 10);
    assert.equal(reference.sections[0].at(-1), 8);
    const compareType = async (pageStyle) => {
      const metrics = pageStyle ?? (await typography());
      const where = p.url() + " at " + width;
      assert.deepEqual(metrics.title, reference.title, where);
      assert.deepEqual(metrics.intro, reference.intro, where);
      if (width <= 760) assert.equal(metrics.inset, reference.inset, where);
      for (const gap of metrics.spacing)
        assert.equal(gap, width <= 760 ? 28 : 32, where);
      for (const h of metrics.sections)
        assert.deepEqual(h, reference.sections[0], where);
    };
    await compareType(reference);
    const total = () =>
      p
        .locator(".ip-matrix table button")
        .evaluateAll((items) =>
          items.reduce((sum, el) => sum + (Number(el.textContent) || 0), 0),
        );
    assert.equal(await total(), records.length);
    assert.equal(await p.locator("#impact-grid.labelled").count(), Number(width <= 760));
    for (const labelled of [width > 760, width <= 760]) {
      await p.locator(".matrix-toggle").press("Enter");
      assert.equal(await p.locator("#impact-grid.labelled").count(), Number(labelled));
      assert.equal(await total(), records.length);
      await fit();
    }
    const bucket = p.locator('[data-key="m3-2"]');
    const n = Number(await bucket.textContent());
    await bucket.press("Enter");
    const chosen = p.locator(".ip-results li");
    assert(n > 0);
    assert.equal(await chosen.count(), n);
    await fit();
    const selected = await chosen.evaluateAll((elements) =>
      elements.map((e) => [
        e.querySelector("time").dateTime,
        e.querySelector("a").hash.split("?")[0].slice(1),
      ]),
    );
    assert.deepEqual(
      selected,
      records
        .filter(
          (r) =>
            r.profile.scale.band === "Large" &&
            ["single", "all"].includes(harmCoverage(r)) &&
            harmGroups(r).every((g) => g.band === "High"),
        )
        .map((r) => [r.disclosed?.slice(0, 10) || r.regulatory.published, r.id])
        .sort(([a, i], [b, j]) => b.localeCompare(a) || i.localeCompare(j)),
    );
    const verifySelection = async () => {
      const ids = await chosen
        .locator("a")
        .evaluateAll((links) =>
          links.map((a) => a.hash.slice(1).split("?")[0]),
        );
      assert.deepEqual(await downloadedIDs("#impact-export"), ids);
      assert.deepEqual(
        await downloadedIDs("#impact-ratings"),
        ids.flatMap((id) => {
          const r = records.find((record) => record.id === id);
          return Array(Math.max(1, harmGroups(r).length)).fill(id);
        }),
      );
    };
    if (width === 390 || width === 1440) await verifySelection();
    await chosen.first().locator("a").click();
    await p.waitForSelector(".ip-card");
    // On phones put the scoped figures and assessment before the narrative.
    const layout = await p.evaluate(() => {
      const box = selector => document.querySelector(selector).getBoundingClientRect();
      const facts = box(".ip-card"), copy = box(".story-copy");
      return {
        gaps: [".notice-evidence"].map(selector => {
          const el = document.querySelector(selector);
          return Math.round(el.querySelector("h2").getBoundingClientRect().top -
            el.previousElementSibling.getBoundingClientRect().bottom);
        }),
        vertical: Math.round(box(".case-notes").top - facts.bottom),
        populationFirst: !document.querySelector(".market-summary") ||
          box(".market-summary").bottom <= box(".case-notes").top,
        horizontal: Math.round(facts.left - copy.right),
        aligned: Math.abs(facts.top - copy.top) <= 1,
      };
    });
    for (const gap of layout.gaps) assert(gap >= 24 && gap <= 48, "incident spacing at " + width);
    if (width <= 870) {
      assert(layout.vertical >= 14 && layout.vertical <= 48,"reviewed mobile assessment gap "+layout.vertical);
      assert(layout.populationFirst, "Scoped counts must precede the mobile narrative");
    } else assert(layout.aligned && layout.horizontal >= 32);

    await fit();
    await returnToList();
    await p.waitForSelector(".ip-results");
    assert.equal(await chosen.count(), n);
    await p.locator(".ip-results button").click();
    assert.equal(await chosen.count(), 0);
    for (const mode of ["news", "pdpc"]) {
      await p.locator('[data-mode="' + mode + '"]').click();
      assert.equal(await total(), list(0, mode).length);
    }
    await p.locator('[data-mode="all"]').click();
    await p.selectOption(".ip-controls select", records[0].sector);
    assert.equal(
      await total(),
      records.filter((r) => r.sector === records[0].sector).length,
    );
    await fit();
    await p.selectOption(".ip-controls select", "");
    if (width === 390 || width === 1440) {
      for (const measurement of ["reported", "people"]) {
        await p.locator('[data-measure="' + measurement + '"]').press("Enter");
        const total = await p
          .locator(".geo-bars .ip-bar b")
          .evaluateAll((xs) =>
            xs.reduce((n, x) => n + Number(x.textContent), 0),
          );
        assert.equal(total, records.length);
        await p.locator('[data-key="gLocal"]').press("Enter");
        const sg = chosen.filter({ has: p.locator('a[href^="#SG-3225"]') });
        assert.match(await sg.innerText(), /4,474/);
        assert.equal(
          await chosen
            .filter({ has: p.locator('a[href^="#SG-0026"]') })
            .count(),
          0,
        );
        await sg.locator("a").click();
        await p.locator(".research-detail>summary").click();
        await p.waitForSelector(".geo-evidence");
        assert.match(await p.innerText(".research-detail"), /4,474/);
        assert.match(
          await p.innerText(".market-summary"),
          /4,474\s+people in Singapore/,
        );
        assert((await p.locator(".geo-evidence a").count()) > 0);
        await fit();
        await returnToList();
        await p.waitForSelector(".ip-results");
        assert.equal(
          await p.getAttribute(
            '[data-measure="' + measurement + '"]',
            "aria-pressed",
          ),
          "true",
        );
        await p.locator(".ip-results button").click();
      }
      await p.locator(".geo-detail").press("Enter");
      assert.equal(await p.locator(".geo-bars .ip-bar").count(), 8);
      await p.locator(".geo-detail").press("Enter");
      assert.equal(await p.locator(".geo-bars .ip-bar").count(), 5);
      await p.locator('[data-key="gUnlocated"]').press("Enter");
      await p.selectOption(".geo-order select", "largest");
      const rank = new Map(records.map((r) => [r.id, r.profile.scale.people]));
      const sequence = (
        await chosen
          .locator("a")
          .evaluateAll((links) =>
            links.map((a) => a.hash.slice(1).split("?")[0]),
          )
      ).map((id) => rank.get(id));
      assert.deepEqual(
        sequence,
        records
          .filter((r) => r.geography.population_scope === "Unknown")
          .map((r) => r.profile.scale.people)
          .sort((a, b) => b - a),
      );
      await fit();
      await verifySelection();
      await chosen.first().locator("a").click();
      await p.waitForSelector(".research-detail");
      await returnToList();
      await p.waitForSelector(".geo-order select");
      assert.equal(await p.inputValue(".geo-order select"), "largest");
      await p.selectOption(".geo-order select", "date");
      await p.locator(".ip-results button").click();
      await p.click('[data-key="gAcross"]');
      assert.match(await p.innerText(".ip-results"), /400,000 accounts/);
      await fit();
      await p.locator(".ip-results button").click();
      for (const prefix of ["e", "s", "c", "g"]) {
        const bar = p
          .locator('button[data-key^="' + prefix + '"]:enabled')
          .first();
        const expected = Number(await bar.locator("b").innerText());
        await bar.click();
        assert.equal(await chosen.count(), expected);
        const dates = await chosen
          .locator("time")
          .evaluateAll((times) => times.map((t) => t.dateTime));
        assert.deepEqual(dates, [...dates].sort().reverse());
        await fit();
        await p.locator(".ip-results button").click();
      }
      await p.locator('[data-key="cg3"]').click();
      assert.equal(
        await chosen.count(),
        records.filter((r) => !r.profile.scale.people).length,
      );
      await fit();
      await p.locator(".ip-results button").click();
      await p.locator(".ip-tree button").click();
      assert.equal(
        await p.locator(".ip-tree>div").count(),
        records.filter((r) => r.profile.facts.suppliers?.length).length,
      );
      assert.equal(
        await p.locator(".ip-tree li").count(),
        records.flatMap((r) => r.profile.facts.suppliers || []).length,
      );
      await fit();
      assert.equal(await p.locator(".ip-intro a,.ip-intro button").count(), 0);
      await p.goto(file + "#impact?section=geography");
      await p.waitForSelector(".ip-geo");
      assert(
        await p
          .locator(".ip-geo")
          .evaluate((n) => n.getBoundingClientRect().top < innerHeight),
      );
      await followNavigation(p, 'footer .foot-links a[href="#method"]');
      await p.waitForSelector("article h1");
      await fit();
    }
    if ([320, 390, 1440].includes(width)) {
      for (const mode of ["news", "pdpc"]) {
        await p.goto(file + "#patterns?days=0&breakdown=1&mode=" + mode);
        await p.waitForSelector(".effects summary");
        const daily = await orderedGroups(
          ".effects",
          mode === "news" ? "disclosed" : "published",
          mode,
        );
        assert(daily >= list(0, mode).length);
        for (const [i, [start, end]] of intervals.entries()) {
          await p.selectOption("#interval", String(i));
          const pairs = list(0, mode).filter((r) => {
            const a = r[start] ?? r.regulatory?.[start],
              b = r[end] ?? r.regulatory?.[end];
            return a && b && a.slice(0, 10) <= b.slice(0, 10);
          });
          assert.equal(
            await orderedGroups("#duration", end, mode),
            pairs.length,
          );
        }
        await fit();
      }
    }
    await p.goto(file + "#register?days=30");
    await p.waitForSelector(".timeline-heading"); if(!await p.isVisible("#chart")) await p.click(".timeline-heading");
    assert.equal(await p.getAttribute(".period[aria-pressed=true]", "data-h"), "28");
    assert.match(p.url(), /days=28/);
    const hero = await typography();
    assert.equal(hero.title[2], "400");
    assert.equal(hero.title.at(-1), width <= 760 ? 4 : 12);
    assert.equal(hero.intro[0], width <= 760 ? "15px" : "16px");
    assert.equal(hero.inset, reference.inset);
    const control = await searchMetrics();
    assert.equal(await p.locator("footer").count(), 1);
    assert.equal(
      await p.locator("footer .site-status").innerText(),
      "Offline copy",
    );
    assert.equal(
      await p.locator("footer .check-bars i").count(),
      health.checks.length,
    );
    assert.equal(await p.locator(".intro .checkline").count(), 0);
    assert.deepEqual(await p.locator("header nav summary").allTextContents().then(labels => labels.map(label => label.trim())), ["Collections", "Advice", "Research & data", "About"]);
    assert.equal(await p.locator('header a[href$="/collections"]').count(), 1);
    assert.equal(await p.locator("footer .foot-links a").count(), 19);
    assert.equal(await p.locator('header a[href$="/quarterly"],footer a[href$="/quarterly"]').count(), 2);
    assert.equal(
      await p
        .locator(".jump-list,#choose-date,.history-coverage,.chart-options")
        .count(),
      0,
    );
    assert.doesNotMatch(
      await p.innerText("main"),
      /Choose date|Coverage by year|Jump to incidents/,
    );
    assert.doesNotMatch(
      await p.locator("body").innerText(),
      /Older scan|Scan delayed/,
    );
    await followNavigation(p, "footer .foot-links a[href='#notices']");
    await p.waitForSelector(".notice-page");
    assert.equal(await p.locator(".notice-page .quality").count(), 0);
    await p.fill("#notice-finder", "MyRepublic");
    assert.equal(await p.locator("#notice-matches a[href^='#SG-']").count(), 2);
    assert.equal(await p.locator(".notice-row:visible").count(), 0);
    await p.locator("#notice-matches a").first().press("Enter");
    await p.waitForSelector(".detail");
    await returnToList();
    await p.waitForSelector("#notice-matches a:focus");
    assert.equal(await p.inputValue("#notice-finder"), "MyRepublic");
    await p.fill("#notice-finder", "DBS");
    assert.match(await p.innerText("#notice-matches"), /Related name · DBS/);
    await p.fill("#notice-finder", "");
    if (await p.locator(".safety-note a[href*='from=notices']").count()) {
      const link = p.locator(".safety-note a[href*='from=notices']").first();
      await link.evaluate((el) => (el.closest("details").open = true));
      await link.press("Enter");
      await p.waitForSelector(".detail");
      assert.equal(await p.getAttribute(".return", "href"), "#notices");
      await p.goBack();
      await p.waitForSelector(".safety-note[open] a:focus");
    }
    await p.locator("footer .scan-result").press("Enter");
    await p.waitForSelector("#health summary");
    assert(
      await p
        .locator("#health summary")
        .evaluate((el) => el === document.activeElement),
    );
    await p.keyboard.press("Enter");
    assert(await p.locator("#health table").isVisible());
    await p.goto(file + "#register?days=28");
    await p.waitForSelector("#q");
    assert.equal(control[5], 0);
    assert.equal(await p.inputValue("#basis"), "listed");
    assert.equal(await p.locator(".counts,.date-basis").count(), 0);
    if (width <= 760) {
      assert.equal(await p.locator("#timeline-filters select:visible").count(), 0);
      await p.click("#filters");
      assert.equal(await p.locator("#timeline-filters select:visible").count(), 4);
      await p.click("#filters");
    }
    assert.equal(control[0], 44);
    assert.equal(control[1], "16px");
    assert.equal(await p.locator("#trend").count(), 0);
    assert(await p.isVisible(".timeline-heading"));
    assert(await p.isVisible("#rows .meta"));
    assert(await p.isVisible("#sort"));
    assert(await p.isVisible("#chart"));
    assert.equal(await p.locator(".day").count(), 28);
    const dates = p.locator(".day:enabled");
    if (await dates.count() > 1) {
      await dates.first().press("ArrowRight");
      assert(await dates.nth(1).evaluate(el => el.matches(":focus")));
      await dates.nth(1).press("Home");
      assert(await dates.first().evaluate(el => el.matches(":focus")));
    }
    const ticks = await p.locator(".day span:visible").allTextContents();
    assert(ticks.filter(Boolean).length >= 5, "Four-week date labels");
    assert.equal(await p.locator(".intro .safety-note").count(), 0);
    const recent = select(records, release.updates_through || release.through, {
      mode: "news",
      period: 5,
    });
    assert.deepEqual(
      await p
        .locator("#rows .item")
        .evaluateAll((as) => as.map((a) => a.hash.split("?")[0])),
      list(28).slice(0,25).map((r) => "#" + r.id),
    );
    await p.waitForSelector(".item");
    await count(list(28).length);
    await fit();
    if (recent.length) {
      await p.click('#rows .item[href^="#' + recent[0].id + '"]');
      await p.waitForSelector(".detail");
      assert((await p.innerText(".detail")).includes(recent[0].organisation));
      await fit();
      await returnToList();
      await p.waitForSelector("#q");
      await count(list(28).length);
    }
    assert.deepEqual(await p.locator(".period").allTextContents(), [
      "7 days",
      "4 weeks",
      "90 days",
      "1 year",
      "All time",
    ]);
    if(!await p.isVisible('#chart')) await p.click('.timeline-heading');
    await chooseRange(p, 7);
    await count(list(7).length);
    assert(await p.isVisible("#chart"));
    await chooseRange(p, 365);
    await count(list(365).length);
    const monthly = buckets(list(365), release.through, "listed", 365);
    assert.deepEqual(
      await p
        .locator(".legend span")
        .evaluateAll((xs) => xs.map((el) => parseInt(el.textContent, 10))),
      [
        list(365).filter((r) => r.disclosed).length,
        list(365).filter((r) => !r.disclosed).length,
      ],
    );
    assert(
      await p
        .locator(".day span")
        .evaluateAll(
          (labels) =>
            labels.filter(
              (l) => l.textContent && getComputedStyle(l).display !== "none",
            ).length >= 6,
        ),
    );
    if (
      width === 390 &&
      ["2026-12-14.15", "2026-12-16.1", "2026-12-16.2"].includes(
        release.version,
      )
    )
      assert.equal(
        await p.locator(".story .brand img").count(),
        list(365).slice(0, 25).filter(r => brand(r).includes("<img")).length,
      );
    assert.equal(await p.locator(".plot .day").count(), monthly.length);
    await fit();
    if (list(365).length) {
      await p.locator(".day:enabled").last().press("Enter");
      await count(monthly.findLast((b) => b.n).n);
      await p.click("#clear");
      await count(list(365).length);
    }
    await p.click("#reset");
    if ([390, 1440].includes(width) && release.through === "2026-12-14") {
      for (const [term, expected] of [
        ["Money Smart", ["SG-0021"]],
        ["lovebonito", ["SG-0026", "SG-3225"]],
      ]) {
        await p.fill("#q", term);
        assert.equal(await p.getAttribute(".period[aria-pressed=true]", "data-h"), "0");
        await fit();
        await p.waitForSelector(".item");
        assert.equal(await p.inputValue("#q"), term);
        assert.deepEqual(
          await p
            .locator(".item")
            .evaluateAll((xs) => xs.map((x) => x.hash.slice(1).split("?")[0])),
          expected,
        );
        if (term === "lovebonito") {
          const labels = await p.locator(".item strong").allTextContents();
          assert(labels.every((t) => t.includes("Love, Bonito")));
        }
        await fit();
        await p.click("#reset");
      }
    }
    if ([320, 390, 1440].includes(width)) {
      const ids = () =>
        p
          .locator(".item")
          .evaluateAll((rows) =>
            rows.map((a) => a.hash.slice(1).split("?")[0]),
          );
      if (!(await p.isVisible("#sort"))) await p.click("#filters");
      for (const order of ["updated", "largest", "name", "oldest", "newest"]) {
        await p.selectOption("#sort", order);
        await expand("#rows");
        const actual = await ids();
        assert.deepEqual(
          actual,
          orderRows(list(28), "listed", order).map((r) => r.id),
        );
        await fit();
      }
      await p.selectOption("#sort", "largest");
      await p.locator(".item").first().press("Enter");
      await p.waitForSelector(".reader-action");
      await returnToList();
      await p.waitForSelector(".timeline-heading"); if(!await p.isVisible("#chart")) await p.click(".timeline-heading");
      assert.equal(await p.inputValue("#sort"), "largest");
      assert.equal(await p.locator(".item:focus").count(), 1);
      await p.fill("#q", "K Box Entertainment");
      await p.press("#q", "Enter");
      await chooseBasis("news");
      assert.equal(await p.inputValue("#q"), "K Box Entertainment");
      assert.equal(await p.inputValue("#sort"), "largest");
      assert.equal(await p.locator("#earlier .other").count(), 0);
      assert.equal(await p.getAttribute(".period[aria-pressed=true]", "data-h"), "0");
      await p.waitForSelector('.item[href^="#SG-3081"]');
      assert.equal(await p.inputValue("#q"), "K Box Entertainment");
      assert.equal(await p.inputValue("#sort"), "largest");
      // Exercise the cross-view link with a record still awaiting a public date.
      const pending = records.find((r) => r.regulatory && !r.disclosed);
      assert(pending);
      await p.fill("#q", pending.id);
      await p.locator('#earlier .other[href*="mode=pdpc"]').press("Enter");
      await p.waitForSelector(`.item[href^="#${pending.id}"]`);
      assert.equal(await p.inputValue("#q"), pending.id);
      assert.equal(await p.inputValue("#sort"), "largest");
      await fit();
      await p.goto(file + "#research");
      await p.locator(".notice-analysis>summary").press("Enter");
      await p.waitForSelector(".quality");
      await p.locator(".quality summary").first().press("Enter");
      assert((await p.locator(".quality[open] a").count()) > 0);
      await fit();
      await p.goto(file + "#notices");
      await p.locator('.notice-row[href^="#SG-0001"]').press("Enter");
      await p.waitForSelector(".notice-evidence .milestone");
      assert.match(await p.innerText(".reader-action"), /Yellow means affected/);
      assert.equal(await p.locator(".notice-dates").count(), 0);
      await fit();
      await returnToList();
      await p.waitForSelector(".notice-row:focus");
      assert.equal(await p.locator(".notice-row:focus").count(), 1);
      await p.goto(file + "#register?days=0");
      await p.waitForSelector(".item");
      await count(list(0).length);
      await expand("#rows");
      assert.deepEqual(
        await ids(),
        list(0).map((r) => r.id),
      );
      assert.equal(
        await p.locator(".story .brand").count(),
        list(0).filter(brand).length,
      );
      await p.evaluate(() =>
        Promise.all(
          [...document.querySelectorAll(".brand img")].map((img) =>
            img.decode(),
          ),
        ),
      );
      await p.click("#reset");
    }
    await p.fill("#q", "mycarforum");
    await p.press("#q", "Enter");
    await count(1);
    await p.locator(".item").first().press("Enter");
    await p.waitForSelector(".detail");
    await fit();
    assert.equal(
      await p.locator("ol li").count(),
      records.find((r) => r.id === "SG-0002").sources.length,
    );
    await returnToList();
    await p.waitForSelector("#q");
    assert.equal(await p.inputValue("#q"), "mycarforum");
    await p.fill("#q", "qzxqzx");
    await count(0);
    await p.click("#reset");
    if (!(await p.isVisible("#state"))) await p.click("#filters");
    await p.selectOption("#state", "Reported");
    await count(list(28).filter((r) => r.status === "Reported").length);
    await chooseBasis("news");
    assert.equal(await p.inputValue("#state"), "Reported");
    await chooseBasis("pdpc");
    assert.equal(await p.inputValue("#state"), "");
    await count(list(28, "pdpc").length);
    await chooseRange(p, 0);
    await count(list(0, "pdpc").length);
    await fit();
    for (const outcome of [
      "Warning",
      "Directions",
      "No PDPA breach found",
      "Financial penalty",
      "Voluntary undertaking",
    ]) {
      await p.selectOption("#state", outcome);
      await count(
        list(0, "pdpc").filter((r) => r.regulatory.outcome === outcome).length,
      );
      await fit();
    }
    await p.click("#reset");
    assert.equal(await p.inputValue("#basis"), "listed");
    await count(list(28).length);
    await chooseRange(p, 90);
    await count(list(90).length);
    await followNavigation(p, 'header nav a[href^="#patterns"]');
    await p.waitForSelector(".pattern-more");
    assert.deepEqual(await p.locator(".period").allTextContents(), ["Weekly","Monthly","Yearly"]);
    await p.click(".pattern-more > summary");
    await compareType();
    const secondaryControl = await searchMetrics();
    assert.deepEqual(secondaryControl, [44, control[1], control[2], "6px", "Name or ID", 0]);
    await fit();
    await p.selectOption("#interval", "1");
    assert.equal(await p.inputValue("#basis"), "news");
    assert.equal(await p.locator("#basis option").count(), 3);
    assert.match(
      await p.innerText(".intro .overview"),
      /public disclosure date/,
    );
    const measured = list(90, "news").filter(
      (r) => r.discovered && r.notified && r.notified >= r.discovered,
    );
    assert.equal(await p.locator("#duration li").count(), measured.length);
    await p.locator("#duration summary").first().press("Enter");
    await fit();
    await p.locator("#duration details[open] a").first().click();
    await p.waitForSelector(".milestone .cite");
    await returnToList();
    await p.waitForSelector("#interval");
    assert.equal(await p.inputValue("#interval"), "1");
    await chooseBasis("pdpc");
    assert.equal(await p.inputValue("#interval"), "3");
    await p.locator(".effects summary").first().press("Enter");
    await fit();
    await chooseBasis("news");
    assert.equal(await p.inputValue("#interval"), "0");
    const sector = p.locator(".sectorbar").first();
    const expected = +(await sector.locator("b").innerText());
    await sector.click();
    await p.waitForSelector(".item");
    await count(expected);
    await p.click("#reset");
    await followNavigation(p, 'header nav a[href^="#patterns"]');
    await p.click(".pattern-more > summary");
    await p.waitForSelector(".sectorbar");
    assert.equal(
      await p
        .locator(".jump-list,#choose-date,.history-coverage,.chart-options")
        .count(),
      0,
    );
    // The cutoff can be a quiet day. Select the latest populated bar.
    const dailyNews = buckets(list(90, "news"), release.through, "news", 90);
    const latestNews = dailyNews.findLast((day) => day.n);
    const enabledDays = p.locator(".day:enabled");
    assert.equal(
      await enabledDays.count(),
      dailyNews.filter((day) => day.n).length,
    );
    if (latestNews) {
      await enabledDays.last().press("Enter");
      await p.waitForSelector("#clear");
      await count(latestNews.n);
      assert.equal(await p.inputValue("#basis"), "news");
    }
    await p.click("#reset");
    await chooseRange(p, 0);
    await count(list(0).length);
    assert(await p.isVisible("#chart"));
    const firstAnnual = p.locator(".annual .day").first();
    await firstAnnual.press("Enter");
    await count(buckets(list(0), release.through, "listed", 0)[0].n);
    assert.equal(await firstAnnual.getAttribute("aria-pressed"), "true");
    await p.locator("#clear").press("Enter");
    await count(list(0).length);
    assert(await firstAnnual.evaluate((el) => document.activeElement === el));
    await fit();
    await followNavigation(p, 'footer .foot-links a[href="#archive"]');
    await p.waitForSelector(".publication");
    assert.equal(
      await p.locator(".publication").count(),
      Math.min(25, archive.length),
    );
    await expand("#reports");
    assert.equal(await p.locator(".publication").count(), archive.length);
    await fit();
    await p.locator('[data-year="2019"]').press("Enter");
    await expand("#reports");
    assert.equal(
      await p.locator(".publication").count(),
      archive.filter((e) => e.published.startsWith("2019")).length,
    );
    await p.click("#clear");
    await p.selectOption("#state", "unlinked");
    await expand("#reports");
    assert.equal(
      await p.locator(".publication").count(),
      archive.length -
        new Set(
          records.flatMap((r) =>
            r.sources.filter((s) => s.publisher === "PDPC").map((s) => s.url),
          ),
        ).size,
    );
    await p.click("#reset");
    assert.deepEqual(await searchMetrics(), secondaryControl);
    await p.fill("#q", "SG-5132");
    assert.equal(await p.locator(".publication").count(), 2);
    await p.fill("#q", "SG-2008");
    assert.equal(await p.locator(".publication").count(), 1);
    await p.click('.publication a[href="#SG-2008"]');
    await p.waitForSelector(".detail");
    assert(
      (await p.locator(".detail h1").textContent()).includes("SingHealth"),
    );
    await fit();
    await p.goto(file + "#SG-5144");
    await p.locator(".research-detail>summary").press("Enter");
    await p.getByText("What the evidence shows").waitFor();
    assert((await p.locator(".detail").textContent()).includes("Availability"));
    await fit();
    await p.goto(file + "#SG-2031");
    await p.locator(".research-detail>summary").press("Enter");
    await p.getByText("Figures in the sources").waitFor();
    const toppan = records.find((r) => r.id === "SG-2031");
    assert.deepEqual(
      await p
        .locator(".research-detail h2 .cite, dl .cite")
        .evaluateAll((links) => links.map((a) => a.href)),
      [...new Set(toppan.figures.map((f) => f.source))],
    );
    assert.deepEqual(
      await p
        .locator(".milestone .cite")
        .evaluateAll((links) => links.map((a) => a.href)),
      [toppan.citations.occurred, toppan.citations.disclosed, toppan.updates[0].source],
    );
    await fit();
    await p.goto(file + "#SG-0031");
    assert.equal(await p.locator('[aria-controls="record-evidence"]').count(), 0);
    assert(await p.isVisible("#record-evidence h2"));
    assert(await p.isVisible("#record-corrections a"));
    assert(await p.isHidden(".revisions"));
    await p.locator(".research-detail > summary").press("Enter");
    await p.locator(".revisions").waitFor({ state: "visible" });
    assert.equal(
      await p.locator(".revisions a").count(),
      new Set(records.find((r) => r.id === "SG-0031").revisions.map(c=>JSON.stringify([c.edition,c.reason,c.source]))).size,
    );
    await fit();
    await p.goto(file + "#SG-0001");
    await p
      .locator(".detail ol")
      .getByText(/Updated 14 Dec 2026/)
      .waitFor();
    await fit();
    await p.goto(file + "#SG-0004");
    await p
      .locator(".detail ol")
      .getByText(/No Singapore-only figure/)
      .waitFor();
    await fit();
    assert.equal(
      await p
        .locator('.milestone a[aria-label^="Follow-up reporting"]')
        .count(),
      2,
    );
    await p.locator('.detail a[href^="#contribute"]').click();
    await p.waitForSelector("#notice-requests", { state: "attached" });
    assert.match(await p.innerText("#suggest"), /SG-0004/);
    if (width === 390) {
      const [file] = await Promise.all([
        p.waitForEvent("download"),
        p.click("#suggest"),
      ]);
      assert.equal(
        JSON.parse(fs.readFileSync(await file.path(), "utf8")).id,
        "SG-0004",
      );
    }
    assert.deepEqual(
      (
        await p
          .locator("#notice-requests a")
          .evaluateAll((links) =>
            links.map(
              (a) => /^#contribute\?task=notice&id=(SG-\d+)$/.exec(a.hash)?.[1],
            ),
          )
      ).sort(),
      [...requests].sort(),
    );
    await fit();
    await followNavigation(p, 'footer .foot-links a[href="#sources"]');
    await p.waitForSelector(".sourceList");
    await compareType();
    if (width === 390 || width === 1440) {
      assert.equal(await p.locator(".sourceList p").count(), 0);
      await p.locator(".sourceList details").evaluateAll((nodes) =>
        nodes.forEach((n) => {
          n.open = true;
          n.dispatchEvent(new Event("toggle"));
          n.open = false;
        }),
      );
      assert((await p.locator(".sourceList p").count()) > 0);
      const sources = await p
        .locator(".sourceList details")
        .evaluateAll((nodes) =>
          nodes.map((n) =>
            [...n.querySelectorAll("p")].map((row) =>
              [...row.querySelectorAll("a[target]")].map((link) => {
                const date = link.querySelector("time");
                if (date) return date.dateTime;
                if (link.textContent.trim() !== "Supporting document ↗")
                  throw new Error(
                    "Unlabelled source without a publication day",
                  );
                return "";
              }),
            ),
          ),
        );
      assert.equal(
        sources.flat(2).filter((day) => day === "").length,
        records.flatMap((r) => r.sources).filter((s) => s.published === null)
          .length,
      );
      for (const publisher of sources) {
        const dates = publisher.map((d) => d[0]);
        assert.deepEqual(dates, [...dates].sort().reverse());
        for (const row of publisher) {
          assert(row.length);
          assert(
            row.every((day) => day === "" || /^\d{4}-\d{2}-\d{2}$/.test(day)),
          );
          assert.deepEqual(row, [...row].sort().reverse());
        }
      }
      await p
        .locator(".sourceList summary")
        .filter({ hasText: "CNA" })
        .first()
        .press("Enter");
      await fit();
    }
    await p.locator("#health summary").press("Enter");
    assert.equal(
      await p.locator("#health tbody tr").count(),
      health.checks.length,
    );
    await fit();
    await followNavigation(p, 'header nav a[href="#about"]');
    await p.waitForSelector('article a[href*="verisframework"]');
    const about = await typography();
    assert.equal(about.title[2], reference.title[2]);
    assert(parseFloat(about.title[0]) >= 32 && about.title.at(-1) >= 12);
    assert(parseFloat(about.intro[0]) >= 16);
    for (const heading of about.sections) assert.deepEqual(heading, reference.sections[0]);
    await fit();
    await followNavigation(p, 'header nav a[href="#data"]');
    await p.waitForSelector("[data-file]", { state: "attached" });
    await fit();
    await p.waitForSelector(".data-scroll");
    await compareType();
    assert.equal(await p.locator(".data-link").count(), 10);
    assert.deepEqual(await searchMetrics(), secondaryControl);
    const displayed = await p
      .locator(".data-link")
      .evaluateAll((links) =>
        links.map((a) => [
          a.hash.split("?")[0].slice(1),
          !!a.querySelector(".brand img"),
        ]),
      );
    for (const [id, marked] of displayed)
      assert.equal(marked, brand(records.find((r) => r.id === id)).includes("<img"));
    await p
      .locator(".data-link img")
      .evaluateAll((imgs) => Promise.all(imgs.map((i) => i.decode())));
    if ([320, 390, 1440].includes(width)) {
      await p.locator("#dq").fill("SG-3372");
      assert(await p.isHidden(".data-pager"));
      assert.deepEqual(await downloadedIDs("#export-view"), ["SG-3372"]);
      await p.locator("#dq").fill("SG-0050");
      assert.deepEqual(await downloadedIDs("#export-view"), ["SG-0050"]);
      await p.click("#cite-view");
      await p.click(".all-files>summary");
      // The button has a layout box before the opening panel stops clipping it.
      await p.waitForFunction(() => {
        const files = document.querySelector(".all-files[open]");
        return files && files.getBoundingClientRect().bottom >=
          files.querySelector("#dexport-ratings").getBoundingClientRect().bottom;
      });
      assert.deepEqual(await downloadedIDs("#dexport-ratings"), [
        "SG-0050",
        "SG-0050",
      ]);
      await p.click(".all-files>summary");
      const citation = await p.innerText("#selection-citation .citation-text");
      for (const expected of [
        release.version,
        "CC BY 4.0",
        "SG-0050",
        "1 incident",
      ])
        assert(citation.includes(expected), expected);
      await p.click("#cite-view");
      await p.locator("#dq").fill("lovebonito");
      assert.equal(await p.locator(".data-link").count(), 2);
      await p.locator('[data-view="fields"]').press("Enter");
      assert.equal(await p.locator(".field-line").count(), 17);
      await fit();
      await p.click('[data-view="history"]');
      await p.waitForSelector(".change-line");
      await fit();
      await p.click('[data-view="table"]');
      await p.locator("#dq").fill('<img onerror="x">');
      assert.equal(await p.locator("#explorer img").count(), 0);
      assert(await p.locator("#export-view").isDisabled());
      await p.click("#dreset");
      if (await p.isVisible('#dtoggle[aria-expanded="false"]'))
        await p.click("#dtoggle");
      for (const [key, match] of [
        ["both", (r) => r.disclosed && r.regulatory],
        ["disclosure", (r) => r.disclosed],
        ["pdpc", (r) => !r.disclosed && r.regulatory],
      ]) {
        await p.selectOption("#dbasis", key);
        assert(
          (await p.innerText("#dcount")).startsWith(
            records.filter(match).length + " of ",
          ),
        );
      }
      await p.selectOption("#dbasis", "");
      for (const band of ["Limited", "Moderate", "High", "Very high", "none"]) {
        await p.selectOption("#dseverity", band);
        const matching = records.filter((r) =>
          band === "none"
            ? harmCoverage(r) === "none"
            : harmGroups(r).some((g) => g.band === band),
        );
        assert(
          (await p.innerText("#dcount")).startsWith(matching.length + " of "),
        );
      }
      await p.selectOption("#dseverity", "");
      await p.selectOption("#dscope", "Singapore service");
      // The explorer includes confirmed minima even when no size band is known.
      const population = (r) => r.profile.scale.basis === "Lower bound only" && r.impact
        ? {scope: r.impact.scope, people: r.impact.value}
        : {scope: r.geography.population_scope, people: r.profile.scale.people};
      const local = records.filter(r => population(r).scope === "Singapore service");
      assert((await p.innerText("#dcount")).startsWith(local.length + " of "));
      await p.locator('[data-by="people"]').press("Enter");
      await p.locator("#dcolumns").press("Enter");
      await p.locator('#column-menu input[value="sector"]').uncheck();
      await p.locator('#column-menu input[value="title"]').check();
      await fit();
      await p.locator("#ddone").press("Escape");
      const [selection] = await Promise.all([
        p.waitForEvent("download"),
        p.click("#export-view"),
      ]);
      const selected = fs.readFileSync(await selection.path(), "utf8");
      const lines = selected.trimEnd().split("\r\n");
      assert.equal(lines.length, local.length + 1);
      assert.match(lines[0], /"title"/);
      assert.doesNotMatch(lines[0], /"sector"/);
      assert.deepEqual(
        lines.slice(1).map((l) => l.split('"')[1]),
        [...local]
          .sort(
            (a, b) =>
              population(b).people - population(a).people ||
              a.id.localeCompare(b.id),
          )
          .map((r) => r.id),
      );
      await p.click("#dnext");
      const before = p.url();
      const id = await p.locator(".data-link").first().getAttribute("href");
      await p.reload();
      await p.waitForSelector(".data-link");
      assert.equal(
        await p.locator(".data-link").first().getAttribute("href"),
        id,
      );
      await p.locator(".data-link").first().press("Enter");
      await p.waitForSelector(".detail");
      await returnToList();
      await p.waitForSelector(".data-link");
      assert.equal(p.url(), before);
      assert.equal(await p.locator(".data-link:focus").count(), 1);
      await p.click("#dreset");
      if (await p.isVisible('#dtoggle[aria-expanded="false"]'))
        await p.click("#dtoggle");
      await p.selectOption("#dyear", "2026");
      await p.selectOption("#dsector", "Travel");
      assert.equal(
        await p.locator(".data-link").count(),
        Math.min(
          10,
          records.filter(
            (r) =>
              r.sector === "Travel" &&
              (r.disclosed || r.regulatory.published).startsWith("2026"),
          ).length,
        ),
      );
      await p.click("#dreset");
    }
    console.log("Passed", width);
  }
  assert.equal(
    await p.locator("[data-file]").count(),
    Object.keys(
      JSON.parse(fs.readFileSync("dist/manifest.json", "utf8")).sha256,
    ).length + 3, // manifest plus the current CSV and JSON incident notes
  );
  await p.click(".all-files>summary");
  for (const button of await p.locator("[data-file]").all()) {
    const name = await button.getAttribute("data-file");
    // Space out the bulk QA pass. Chrome can drop a burst of automated downloads.
    await p.waitForTimeout(200);
    const [d] = await Promise.all([p.waitForEvent("download"), button.click()]);
    assert.deepEqual(
      fs.readFileSync(await d.path()),
      fs.readFileSync("dist/" + name),
    );
  }
  await p.goto(pathToFileURL("dist/data.html").href);
  await p.waitForSelector(".data-scroll");
  assert.match(p.url(), /#data$/);
  await p.goto(pathToFileURL("dist/impact.html").href);
  await p.waitForSelector(".ip-matrix");
  const [impactFile] = await Promise.all([
    p.waitForEvent("download"),
    p.locator(".ip-save").click(),
  ]);
  assert.deepEqual(
    fs.readFileSync(await impactFile.path()),
    fs.readFileSync("dist/impact.csv"),
  );
  await p.goto(file + "#register?days=1");
  await p.waitForSelector(".timeline-heading"); if(!await p.isVisible("#chart")) await p.click(".timeline-heading");
  assert.equal(await p.getAttribute(".period[aria-pressed=true]", "data-h"), "7");
  assert.match(p.url(), /days=7/);
  await p.goto(file + "#register?mode=pdpc&days=0");
  await p.waitForSelector(".story");
  await p
    .locator(".brand img")
    .evaluateAll((imgs) => Promise.all(imgs.map((el) => el.decode())));
  for (const width of [320, 390, 760, 761, 1024, 1360]) {
    const crossing = (p.viewportSize().width <= 640) !== (width <= 640);
    await p.setViewportSize({ width, height: 880 });
    await p.goto(file + "#data");
    await p.waitForSelector(".data-scroll");
    // Wait for the responsive footer to apply the new breakpoint. The
    // disclosure can still be open from desktop when the viewport changes.
    if (crossing) await p.waitForFunction(() => {
      const groups = [...document.querySelectorAll("footer .foot-links details")];
      const compact = matchMedia("(max-width: 640px)").matches;
      return groups.length && groups.every(group =>
        group.open === (!compact || group.contains(document.activeElement)));
    });
    await followNavigation(p, 'footer .foot-links a[href="#organisations"]');
    await p.waitForSelector(".library-link");
    await p.selectOption("#library-mode", "repeat");
    await p.fill("#library-q", "lovebonito");
    await fit();
    await p.locator(".library-link").first().press("Enter");
    await p.waitForSelector(".history-link");
    assert.equal(await p.locator(".org-history").count(), 2);
    await fit();
    await p.locator(".history-link").last().press("Enter");
    await p.waitForSelector(".org-link");
    await returnToList();
    await p.waitForSelector(".history-link");
    assert.equal(await p.locator(".history-link:focus").count(), 1);
    await returnToList();
    await p.waitForSelector("#library-q");
    assert.equal(await p.inputValue("#library-q"), "lovebonito");
    await followNavigation(p, 'footer .foot-links a[href="#releases"]');
    await p.waitForSelector(".edition");
    await p.click(".merge-notes summary");
    await fit();
    await followNavigation(p, 'footer .foot-links a[href="#api"]');
    await p.waitForSelector(".api-code");
    await fit();
    await followNavigation(p, 'footer .foot-links a[href="#worklists"]');
    await p.waitForSelector(".library-entry");
    for (const key of [
      "geography",
      "corroborate",
      "population",
      "disclosure",
      "notice",
    ]) {
      await p.selectOption("#library-mode", key);
      await fit();
    }
    await p.selectOption("#library-mode", "geography");
    await p.click("#lib-right");
    const before = p.url();
    const id = new URL(
      await p
        .locator(".prepare")
        .first()
        .evaluate((a) => a.href),
    ).hash.split("id=")[1];
    await p.locator(".prepare").first().press("Enter");
    await p.waitForSelector(".task-help");
    if (width === 390) {
      const [download] = await Promise.all([
        p.waitForEvent("download"),
        p.click("#suggest"),
      ]);
      const body = JSON.parse(fs.readFileSync(await download.path()));
      assert.equal(body.id, id);
      assert.equal(body.field, "geography");
    }
    await p.click(".task-help a");
    await p.waitForSelector("#library-mode");
    assert.equal(p.url(), before);
    if (width === 390) {
      const [download] = await Promise.all([
        p.waitForEvent("download"),
        p.click("#library-export"),
      ]);
      assert.equal(
        fs
          .readFileSync(await download.path(), "utf8")
          .trimEnd()
          .split("\r\n").length,
        records.filter((r) => r.geography.population_scope === "Unknown")
          .length + 1,
      );
    }
  }
  console.log(
    "Library routes, histories, contributor tasks and download selection passed.",
  );
  const noJS = await b.newPage({ javaScriptEnabled: false });
  await noJS.goto(file);
  assert.deepEqual(
    await noJS
      .locator("noscript #register a")
      .evaluateAll((links) => links.map((a) => a.getAttribute("href"))),
    list(0).map((r) => `incidents/${r.id}.html`),
  );
  for (const name of ["notices", "sources", "method", "data", "contribute"]) {
    await noJS
      .locator('footer a[href="#' + name + '"]')
      .last()
      .click();
    await noJS.waitForSelector("noscript #" + name + ":target");
  }
  for (const r of records) {
    const f = pathToFileURL("dist/incidents/" + r.id + ".html");
    assert(fs.existsSync(f));
    const html = fs.readFileSync(f, "utf8");
    assert(html.includes(r.uuid) || html.includes(r.id));
    assert(!html.includes("Fictional"));
    assert(
      html.includes('class="wrap site-footer"') &&
        html.includes('href="/notices" data-file-href="../index.html#notices"') &&
        html.includes('contribute?id=' + r.id + '"'),
    );
    assert(
      html.includes('class="ip-card"') &&
        html.includes('href="../methodology"') &&
        html.includes(
          'href="https://breaches.01-digital.com/methodology/personal-harm"',
        ) &&
        html.includes('href="../api/v1/incidents/' + r.id + '.json"'),
    );
    const overview = html.split('class="ip-card"')[1].split("</section>")[0];
    assert.doesNotMatch(
      overview,
      /\d+\/100|>Unknown<|Insufficient information/,
    );
    const panel = html
      .split('class="explain research-detail"')[1]
      .split('<section id="record-corrections"')[0];
    for (const group of harmGroups(r)) {
      assert(panel.includes(esc(group.group)), r.id);
      assert(panel.includes(scoreLabel(group.score)), r.id);
      if (group.reason) assert(panel.includes(esc(group.reason)), r.id);
      if (group.band) assert(overview.includes(">" + group.band + "<"), r.id);
      for (const url of group.urls) assert(panel.includes(esc(url)), r.id);
    }
    if (r.assessment) assert(html.includes("What the evidence shows"));
    for (const s of r.sources) if (s.role) assert(html.includes(s.role));
  }
  await noJS.locator("noscript #register a").first().click();
  assert((await noJS.locator("article li").count()) > 0);
  assert.deepEqual(errors, []);
  console.log(
    "Downloads match. Static evidence pages and offline navigation passed.",
  );
} finally {
  await b.close();
}

import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import * as data from "../scripts/load.mjs";
import { buildApi } from "../scripts/api.mjs";
import { researchPage } from "../src/research.js";
import { apiPage } from "../src/library.js";

test("Research and API link the same starter kit and contribution route", () => {
  const research = researchPage(data.release, [], "", data.records);
  const api = apiPage(data.records, data.release);
  for (const page of [research, api]) {
    assert.match(page, /href="safesg-starters.zip" download/);
    assert.match(page, /href="#contribute"/);
  }
  assert.match(research, /href="#SG-0057"/);
  assert.match(research, /href="#api"/);
  for (const name of ["timing", "suppliers", "coverage"]) {
    assert.ok(api.includes("python3 study.py " + name));
  }
});

test("Extracted examples reproduce counts and preserve source links without a server", (t) => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "safesg-starters-"));
  t.after(() => fs.rmSync(cwd, { force: true, recursive: true }));
  buildApi(data, cwd);
  const python = (...args) =>
    execFileSync("python3", args, { cwd, encoding: "utf8", stdio: "pipe" });
  python("-m", "zipfile", "-e", "safesg-starters.zip", ".");
  const run = (name) => {
    const result = JSON.parse(python("study.py", name));
    assert.equal(result.edition, data.release.version);
    return result;
  };
  const timing = run("timing");
  assert.equal(
    timing.usable + timing.missing.length + timing.reversed_dates.length,
    data.records.length,
  );
  assert.ok(timing.pairs.some((p) => p.days === 0));
  assert.ok(timing.pairs.every((p) => p.days >= 0));
  const links = Object.values(run("suppliers").providers).flat();
  assert.ok(links.length);
  assert.ok(links.every((row) => row.id && row.source));
  const counts = Object.values(run("coverage").sectors).flatMap((sector) =>
    Object.values(sector),
  );
  assert.equal(
    counts.reduce((sum, x) => sum + x, 0),
    data.records.length,
  );
  python(
    "-c",
    "from study import calendar_day\nassert calendar_day('2026-12-01T16:00:00Z') == calendar_day('2026-12-02')",
  );
  const file = path.join(cwd, "discovery.json");
  fs.writeFileSync(file, JSON.stringify({ edition: "other" }));
  assert.throws(() => run("timing"), /same edition/);
});

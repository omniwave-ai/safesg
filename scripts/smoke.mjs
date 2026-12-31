// Read-only public checks. Configure operator alerts separately from public scan status.
import { createHash } from "node:crypto";
import fs from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { harmVersion, scoreBand } from "../src/harm-label.js";
import { tickerMarkup } from "../src/ticker.js";
import { scanStatus } from "../src/scanner.js";
import baseline from "../data/health.json" with { type: "json" };

const root = process.env.SAFESG_PREVIEW || "https://breaches.01-digital.com/";
const local = process.argv.includes("--monitor");
const state = ".local/site-check.json";
const before =
  local && fs.existsSync(state) ? JSON.parse(fs.readFileSync(state)) : null;
const findings = [];
const check = (condition, reason) => {
  if (!condition) findings.push(reason);
};
const get = async (path) => {
  for (let i = 0; i < 2; i++) {
    try {
      const res = await fetch(new URL(path, root), {
        signal: AbortSignal.timeout(15000),
        cache: "no-store",
        redirect: "error",
      });
      if (!res.ok) throw Error("HTTP " + res.status);
      return Buffer.from(await res.arrayBuffer());
    } catch (err) {
      if (i) throw Error((path || "homepage") + ": " + err.message);
      await wait(800);
    }
  }
};
const json = async (path) => JSON.parse(await get(path));
const report = { checked: new Date().toISOString(), findings };
try {
  const [home, manifestBytes, index, status, ticker] = await Promise.all([
    get(""),
    get("manifest.json"),
    json("api/v1/incidents.json"),
    json("status.json"),
    json("recent-events.json"),
  ]);
  const manifest = JSON.parse(manifestBytes);
  const html = home.toString();
  const payload = JSON.parse(
    html.match(
      /<script id=payload type=application\/json>(.*?)<\/script>/s,
    )?.[1] || "null",
  );
  check(
    html.includes('id="starter"') &&
      html.includes("Singapore data breaches") &&
      html.includes('href="read#register"'),
    "Missing static timeline",
  );
  check(ticker.edition === manifest.version && Array.isArray(ticker.items),
    "Ticker edition does not match the live register");
  if (Array.isArray(ticker.items)) {
    report.ticker = ticker.items.length;
    const markup = tickerMarkup(ticker.items, true);
    check(!html.includes('class="ticker-controls"'), "Outdated ticker controls");
    check(markup ? html.includes(markup) : !html.includes('class="ticker-slides"'),
      "Homepage and ticker feed disagree");
  }
  report.edition = manifest.version;
  report.through = manifest.through;
  check(
    payload?.release.version === manifest.version &&
      index.edition === manifest.version &&
      status.edition === manifest.version,
    "Edition mismatch",
  );
  const ids = new Set(index.records.map((r) => r.id));
  check(
    ids.size > 0 &&
      ids.size === manifest.records &&
      index.records.length === ids.size &&
      payload?.records.length === ids.size &&
      payload.records.every((r) => ids.has(r.id)),
    "Incomplete index",
  );
  const [robots, sitemap, guide, harmPage] = await Promise.all([
    get("robots.txt"),
    get("sitemap.xml"),
    get("guide"),
    get("methodology/personal-harm"),
  ]);
  const base = "https://breaches.01-digital.com/";
  check(
    robots.includes("Sitemap: " + base + "sitemap.xml"),
    "Sitemap unadvertised",
  );
  const listed = new Set(
    Array.from(sitemap.toString().matchAll(/<loc>(.*?)<\/loc>/g), (m) => m[1]),
  );
  check(
    [...ids].every((id) => listed.has(base + "incidents/" + id)) &&
      [
        "",
        "guide",
        "notices",
        "read",
        "data",
        "newsroom",
        "methodology",
        "methodology/personal-harm",
        "research",
        "contribute",
      ].every((page) => listed.has(base + page)),
    "Sitemap missing public pages",
  );
  check(
    guide.includes('rel="canonical" href="' + base + 'guide"') &&
      guide.includes("ScamShield"),
    "Breach guide incomplete",
  );
  check(
    harmPage.includes(
      'rel="canonical" href="' + base + 'methodology/personal-harm"',
    ) &&
      harmPage.includes("SafeSG harm score v0.2") &&
      harmPage.includes("100/100") &&
      harmPage.toString().match(/class="factor"/g)?.length === 4,
    "SafeSG harm score method incomplete",
  );
  const [scoreBytes, csv] = await Promise.all([
    get("api/v2/harm.json"),
    get("harm.csv"),
  ]);
  const scores = JSON.parse(scoreBytes);
  const groupIds = new Set(scores.groups.map((g) => g.incident_id));
  check(
    scores.method_version === harmVersion &&
      scores.api_version === 2 &&
      scores.edition === manifest.version &&
      scores.method === base + "methodology/personal-harm" &&
      scores.groups.every(
        (g) =>
          ids.has(g.incident_id) &&
          g.group &&
          g.sources.length > 0 &&
          (g.score === null
            ? g.band === null && !!g.missing_reason
            : !!scoreBand(g.score) &&
              scoreBand(g.score) === g.band &&
              g.missing_reason === null),
      ) &&
      scores.unscored_records.every((id) => ids.has(id) && !groupIds.has(id)) &&
      groupIds.size + scores.unscored_records.length === ids.size &&
      csv.toString().trimEnd().split("\r\n").length ===
        scores.groups.length + 1 &&
      scores.groups.length === Object.values(payload.harm || {}).flat().length,
    "Harm score data out of sync",
  );
  const sample = index.records[0]?.id;
  if (!/^SG-\d+$/.test(sample)) throw Error("Invalid sample ID");
  const pinned = "releases/" + manifest.version + "/incidents/" + sample;
  const [saved, savedPage, files] = await Promise.all([
    json(pinned + ".json"),
    get(pinned),
    json("research-manifest.json"),
  ]);
  check(
    saved.edition === manifest.version &&
      saved.record?.id === sample &&
      savedPage.includes(base + pinned) &&
      files.version === manifest.version &&
      files.records === ids.size &&
      files.source_sha256 === manifest.sha256["incidents.csv"],
    "Research downloads or archived citation out of sync",
  );
  const dir = "releases/" + manifest.version + "/";
  const [supplement, archivedScores, archivedCSV] = await Promise.all([
    json(dir + "harm-manifest.json"),
    get(dir + "harm.json"),
    get(dir + "harm.csv"),
  ]);
  const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
  check(
    archivedScores.equals(scoreBytes) &&
      archivedCSV.equals(csv) &&
      supplement.edition === manifest.version &&
      supplement.compiled === manifest.compiled &&
      supplement.method_version === scores.method_version &&
      supplement.manifest_sha256 === hash(manifestBytes) &&
      supplement.sha256["harm.json"] === hash(scoreBytes) &&
      supplement.sha256["harm.csv"] === hash(csv) &&
      saved.assessment?.edition_compiled === manifest.compiled &&
      saved.assessment?.method_version === scores.method_version &&
      JSON.stringify(saved.assessment?.groups) ===
        JSON.stringify(scores.groups.filter((g) => g.incident_id === sample)) &&
      savedPage.includes(dir + "harm-manifest.json"),
    "Saved assessment or evidence mismatch",
  );
  const [staticPage, record] = await Promise.all([
    get("incidents/" + sample),
    json("api/v1/incidents/" + sample + ".json"),
  ]);
  check(
    staticPage.includes(sample) &&
      staticPage.includes('class="wrap detail"') &&
      record.record?.id === sample &&
      record.edition === manifest.version,
    "Incident page or evidence missing",
  );
  const [directory, changes, updates] = await Promise.all([
    json("api/v1/organisations.json"),
    json("releases/changes.json"),
    get("updates.xml"),
  ]);
  check(
    directory.edition === manifest.version &&
      changes.at(-1)?.version === manifest.version,
    "Outdated organisation index or edition comparison",
  );
  const repeated = directory.organisations.filter(
    (o) => o.incidents.length > 1,
  );
  check(
    repeated.every((o) => listed.has(o.url)),
    "Missing organisation in sitemap",
  );
  if (repeated.length) {
    const { url, incidents } = repeated[0];
    if (
      !url.startsWith(base) ||
      !/^organisations\/[a-z0-9-]+$/.test(url.slice(base.length))
    )
      throw Error("Invalid organisation path");
    const history = await get(url.slice(base.length));
    check(
      incidents.every((id) => history.includes('href="/incidents/' + id + '"')),
      "Incomplete organisation history",
    );
  }
  const feed = updates.toString();
  const keys = [...feed.matchAll(/<guid [^>]*>([^<]+)<\/guid>/g)].map(
    (m) => m[1],
  );
  check(
    feed.includes("<rss ") &&
      keys.length > 0 &&
      keys.length === new Set(keys).size &&
      keys.length === feed.split("<item>").length - 1,
    "Missing or duplicate RSS updates",
  );
  report.organisations = directory.organisations.length;
  report.editions = changes.length;
  report.updates = keys.length;
  const reports = [...listed].filter((u) => u.startsWith(base + "reports/"));
  const notices = "reports/2026-12-19-notices";
  check(listed.has(base + notices), "Notice review missing from sitemap");
  for (const brief of reports) {
    const route = brief.slice(base.length);
    if (route === notices) {
      const [page, table] = await Promise.all([
        get(route),
        get(route + ".csv"),
      ]);
      check(
        page.includes('href="/' + route + '.csv"') &&
          table.includes('"review_sources"') &&
          table.toString().trim().split("\n").length === 20,
        "Notice review or evidence rows missing",
      );
      continue;
    }
    if (!/^reports\/\d{4}-q[1-4]$/.test(route))
      throw Error("Invalid report path");
    const [page, table] = await Promise.all([get(route), get(route + ".csv")]);
    check(
      page.includes('class="brief-entry"') &&
        table.includes('"in_timeline"') &&
        page.includes('href="' + route.slice(8) + '.csv"'),
      "Quarterly report or CSV missing",
    );
  }
  report.reports = reports.length;
  const names = Object.keys(manifest.sha256);
  check(
    names.length > 0 &&
      Object.keys(payload?.checksums || {}).length === names.length,
    "Missing export checksums",
  );
  for (let pos = 0; pos < names.length; pos += 3)
    await Promise.all(
      names.slice(pos, pos + 3).map(async (name) => {
        if (!/^[a-z]+\.(csv|json|xml)$/.test(name))
          throw Error("Unexpected filename");
        const checksum = hash(await get(name));
        check(
          checksum === manifest.sha256[name] &&
            payload?.checksums[name] === checksum,
          "Checksum mismatch for " + name,
        );
      }),
    );
  report.files = names.length;
  const scan = status.scan;
  const health = scanStatus(scan);
  report.scan = scan?.completed;
  report.passed = health.passed;
  report.total = health.total;
  const roster = new Set(scan?.checks?.map((x) => x.source));
  check(
    health.total === baseline.checks.length &&
      baseline.checks.every((x) => roster.has(x.source)),
    "Unexpected source roster",
  );
  check(
    health.deadline &&
      !health.older &&
      Date.parse(scan.completed) <= Date.now() + 60000,
    "Scan missing or delayed",
  );
  report.failed =
    scan?.checks?.filter((c) => !c.ok || !c.checked).map((c) => c.source) || [];
  if (health.incomplete) findings.push("Incomplete scan");
  if (before?.scan !== report.scan)
    report.repeated = report.failed.filter((n) => before?.failed?.includes(n));
  else report.repeated = before?.repeated || [];
  if (report.repeated.length) findings.push("Repeated source failures");
} catch (e) {
  findings.push(e.message.slice(0, 180));
}
if (local) {
  fs.mkdirSync(".local", { recursive: true });
  const tmp = state + "." + process.pid;
  fs.writeFileSync(tmp, JSON.stringify(report, null, 2) + "\n", {
    mode: 0o600,
  });
  fs.renameSync(tmp, state);
}
console.log(JSON.stringify(report));
if (findings.length) process.exitCode = 1;

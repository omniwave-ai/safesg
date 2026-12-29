import { scanIntervalHours } from "../src/scanner.js";
import { checkProfile } from "./profiles.mjs";
import { claims } from "../src/claims.js";
import fs from "node:fs";
import Ajv from "ajv";
import formats from "ajv-formats";
import assert from "node:assert/strict";
const json = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
export const release = json("data/release.json"),
  schema = json("data/schema.json");
const publishers = new Set(json("data/publishers.json"));
const check = formats(new Ajv({ allErrors: true })).compile(schema);
function validEdition(value) {
  const [day, n] = value.split(".");
  return (
    day < release.through ||
    (day === release.through && +n <= +release.version.split(".")[1])
  );
}
export function validate(rows, edition = release) {
  const ids = new Set(),
    uuids = new Set(),
    keys = new Set();
  for (const r of rows) {
    assert(check(r), r.id + " " + JSON.stringify(check.errors));
    checkProfile(r, edition.through);
    assert(r.disclosed || r.regulatory, r.id + " missing both dates");
    if (r.occurred_month)
      assert(
        !r.occurred &&
          r.regulatory &&
          r.occurred_month <= r.regulatory.published.slice(0, 7),
        r.id + " invalid decision month",
      );
    const key = [
      r.organisation.toLowerCase(),
      r.disclosed ||
        r.occurred ||
        r.occurred_month ||
        r.regulatory.notified_pdpc ||
        r.regulatory.publication_url,
    ].join("/");
    assert(
      !keys.has(key) && !ids.has(r.id) && !uuids.has(r.uuid),
      r.id + " duplicate",
    );
    keys.add(key);
    ids.add(r.id);
    uuids.add(r.uuid);
    const urls = new Set(r.sources.map((s) => s.url));
    assert.equal(urls.size, r.sources.length);
    for (const key of [
      "occurred",
      "discovered",
      "notified",
      "disclosed",
      "impact",
    ]) {
      assert.equal(
        Object.hasOwn(r.citations, key),
        r[key] != null,
        r.id + " cite exactly the known facts: " + key,
      );
    }
    if (Object.hasOwn(r.citations, "notified_pdpc")) {
      assert(
        r.regulatory?.notified_pdpc &&
          r.sources.some(
            (s) =>
              s.url === r.citations.notified_pdpc &&
              s.role === "Authority statement" &&
              s.published >= r.regulatory.notified_pdpc,
          ),
        r.id + " invalid PDPC notice citation",
      );
    }
    for (const { key, value, url } of claims(r)) {
      const source = r.sources.find((s) => s.url === url);
      assert(source, r.id + " unlisted evidence for " + key);
      assert(
        source.published !== null || key === "supporting_document",
        r.id + " undated document cannot establish " + key,
      );
      assert(
        key !== "disclosed" || !source.date_basis,
        r.id + " page update cannot establish a disclosure",
      );
      if (source.published > edition.through)
        assert(
          key === "update" || key === "update_reporting",
          r.id + " later source cannot support frozen facts",
        );
      assert(
        source.role !== "Listing metadata" || key === "disclosed",
        r.id + " metadata cannot support " + key,
      );
      if (["occurred", "discovered", "notified", "disclosed"].includes(key)) {
        assert(
          value.slice(0, 10) <= source.published,
          r.id + " source predates " + key,
        );
      }
    }
    if (r.occurred && r.discovered)
      assert(r.occurred <= r.discovered, r.id + " detection precedes incident");
    for (const revision of r.revisions || []) {
      assert(
        urls.has(revision.source),
        r.id + " revision must cite its own evidence",
      );
      assert(validEdition(revision.edition), r.id + " invalid edition");
      if (r.sources.find((s) => s.url === revision.source)?.published === null)
        assert(
          ["summary", "sources"].includes(revision.field),
          r.id +
            " undated document cannot support a dated or quantitative revision",
        );
    }
    if (r.figures)
      assert.equal(
        new Set(r.figures.map((f) => f.label)).size,
        r.figures.length,
        r.id + " duplicate figure label",
      );
    if (r.assessment) {
      assert(
        urls.has(r.assessment.source),
        r.id + " assessment must cite its own evidence",
      );
      const attrs = r.assessment.attributes;
      assert(
        !attrs.includes("Unknown") || attrs.length === 1,
        r.id + " unknown conflicts with observed attributes",
      );
      assert(
        !(attrs.includes("Confidentiality") && attrs.includes("Possession")),
        r.id + " distinguish actual access from exposure risk",
      );
    }
    for (const s of r.sources) {
      assert.equal(
        Boolean(s.role),
        Boolean(s.scope),
        r.id + " reviewed sources need a role and scope",
      );
      assert.equal(
        s.publisher === "PDPC",
        new URL(s.url).hostname === "www.pdpc.gov.sg",
        r.id + " publisher mismatch",
      );
      const url = new URL(s.url);
      assert(
        publishers.has(url.host) ||
          (r.id === "SG-5248" &&
            s.url ===
              "https://web.archive.org/web/20180918161818/http://www.safra.sg:80/Announcements") ||
          (r.id === "SG-0029" &&
            s.url ===
              "https://web.archive.org/web/20260814193626/https://www.littlelives.com/community-events/press/security-announcement"),
        r.id + " requires a reviewed direct publisher",
      );
      assert(url.protocol === "https:" && !url.username && !url.password);
    }
    const { disclosed: d, regulatory: g } = r;
    if (g) {
      assert(
        r.sources.some(
          (s) =>
            s.publisher === "PDPC" &&
            s.url === g.publication_url &&
            new URL(s.url).hostname === "www.pdpc.gov.sg" &&
            s.published === g.published,
        ),
        r.id + " unlinked PDPC publication",
      );
      const same = rows.filter(
        (x) => x.regulatory?.publication_url === g.publication_url,
      );
      assert(
        same.every(
          (x) =>
            x.regulatory.published === g.published &&
            x.regulatory.outcome === g.outcome,
        ),
      );
      assert.equal(
        same.filter((x) => x.regulatory.penalty_sgd).length,
        g.outcome === "Financial penalty" ? 1 : 0,
        "One penalty per financial decision",
      );
      if (g.notified_pdpc) assert(g.notified_pdpc <= g.published);
    }
    for (const t of [d, r.occurred, r.discovered, r.notified, g?.published])
      if (t) assert(t.slice(0, 10) <= edition.through, r.id + " past snapshot");
    if (r.occurred && d) assert(r.occurred <= d.slice(0, 10));
    const later = new Set(
      r.sources.filter((s) => s.published > edition.through).map((s) => s.url),
    );
    for (const u of r.updates) {
      assert(urls.has(u.source));
      assert(
        !u.reporting?.includes(u.source),
        r.id + " repeated update source",
      );
      for (const url of [u.source, ...(u.reporting || [])]) {
        const s = r.sources.find((s) => s.url === url);
        if (s.published > edition.through) {
          assert(
            u.date > edition.through && s.published <= edition.updates_through,
            r.id + " follow-up source outside release",
          );
          later.delete(url);
        }
        if (url !== u.source)
          assert(s.published >= u.date, r.id + " reporting predates update");
      }
      assert(
        u.date <= edition.updates_through,
        r.id + " follow-up past update cutoff",
      );
    }
    assert.equal(
      later.size,
      0,
      r.id + " later source must support a dated follow-up",
    );
  }
  return rows;
}
const validDay = formats(new Ajv()).compile({ type: "string", format: "date" });
assert(
  [release.through, release.updates_through, release.compiled].every((x) =>
    validDay(x),
  ) &&
    release.through <= release.updates_through &&
    release.updates_through <= release.compiled,
  "invalid release date range",
);
export const records = validate(
  fs
    .readdirSync("data/incidents")
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => {
      const row = json("data/incidents/" + f);
      assert.equal(f, row.id + ".json");
      return row;
    }),
);

// Each retired ID retains the complete original record outside the active set.
export const merges = json("data/merges.json");
assert.deepEqual(
  fs
    .readdirSync("data/merged")
    .filter((s) => s.endsWith(".json"))
    .sort(),
  merges.map((m) => m.id + ".json").sort(),
);
export const mergedRecords = merges.map((m) => {
  assert.deepEqual(Object.keys(m).sort(), [
    "edition",
    "id",
    "into",
    "reason",
    "source",
    "uuid",
  ]);
  assert(/^SG-[0-9]{4,}$/.test(m.id) && validEdition(m.edition));
  const old = json("data/merged/" + m.id + ".json");
  const target = records.find((r) => r.id === m.into);
  assert(target && check(old) && old.id === m.id && old.uuid === m.uuid);
  assert(
    !records.some((r) => r.id === m.id || r.uuid === m.uuid),
    m.id + " already live",
  );
  assert(
    m.reason.length >= 20 && m.reason.length <= 280 && !/[<>]/.test(m.reason),
  );
  assert(old.sources.some((s) => s.url === m.source));
  assert(
    old.sources.every((s) => target.sources.some((t) => t.url === s.url)),
    m.id + " lost evidence",
  );
  assert(
    target.revisions.some(
      (v) => v.edition === m.edition && v.source === m.source,
    ),
    m.id + " needs a sourced merge revision",
  );
  return old;
});

// A listing entry is a publication, never an implicit incident.
export const archive = json("data/publications.json");
const publications = new Map();
for (const entry of archive) {
  const { url, published, type, subject } = entry;
  assert.deepEqual(Object.keys(entry).sort(), [
    "published",
    "subject",
    "type",
    "url",
  ]);
  assert(validDay(published) && published <= release.through);
  assert(
    typeof subject === "string" && subject.trim() && !/[<>]/.test(subject),
  );
  assert(
    [
      "Decision",
      "Undertaking",
      "No breach found by PDPC",
      "Review",
      "Investigation discontinued",
    ].includes(type),
  );
  const parsed = new URL(url);
  assert(
    parsed.origin === "https://www.pdpc.gov.sg" &&
      !parsed.username &&
      !parsed.password,
  );
  assert(!publications.has(url), "duplicate publication");
  publications.set(url, entry);
}
for (const { regulatory: g } of records) {
  if (!g) continue;
  const entry = publications.get(g.publication_url);
  assert.equal(
    entry?.published,
    g.published,
    "Missing or undated publication " + g.publication_url,
  );
  assert(
    ["Decision", "Undertaking", "No breach found by PDPC"].includes(entry.type),
    "unexpected regulatory linkage",
  );
  assert.equal(
    entry.type === "No breach found by PDPC",
    g.outcome === "No PDPA breach found",
  );
  assert.equal(
    entry.type === "Undertaking",
    g.outcome === "Voluntary undertaking",
  );
}

for (const r of records)
  for (const s of r.sources) {
    if (s.publisher !== "PDPC") continue;
    const entry = publications.get(s.url);
    assert(
      entry &&
        entry.published === s.published &&
        ["Decision", "Undertaking", "No breach found by PDPC"].includes(
          entry.type,
        ),
      r.id + " invalid PDPC source",
    );
    if (s.url !== r.regulatory?.publication_url)
      assert(
        r.updates.some((u) => u.source === s.url),
        r.id + " explain secondary PDPC linkage in a dated update",
      );
  }

export const requests = json("data/notice-requests.json");
assert(Array.isArray(requests));
assert.equal(new Set(requests).size, requests.length);
for (const id of requests) {
  const r = records.find((row) => row.id === id);
  assert(r?.disclosed, id + " missing disclosure");
  assert(
    !r.sources.some((s) => s.role && s.role !== "Listing metadata"),
    id + " review the open notice request after adding a source",
  );
}

export function verifyHealth(h) {
  const exact = (v, ...keys) =>
    assert.deepEqual(
      Object.keys(v).sort(),
      keys.sort(),
      "Unexpected health fields",
    );
  exact(h, "completed", "interval_hours", "cycle_ok", "checks", "citations");
  const stamp = (v) =>
    typeof v === "string" &&
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|\+00:00)$/.test(v) &&
    Number.isFinite(Date.parse(v));
  assert(
    stamp(h.completed) &&
      [4, scanIntervalHours].includes(h.interval_hours) && // Earlier editions used four-hour scans.
      typeof h.cycle_ok === "boolean",
  );
  assert(
    Array.isArray(h.checks) &&
      h.checks.length &&
      new Set(h.checks.map((c) => c.source)).size === h.checks.length,
  );
  for (const c of h.checks) {
    exact(c, "source", "kind", "checked", "last_success", "ok");
    assert(
      /^[a-zA-Z0-9 ()&.-]{1,64}$/.test(c.source) &&
        ["Publisher", "Availability"].includes(c.kind) &&
        typeof c.ok === "boolean",
    );
    for (const t of [c.checked, c.last_success])
      assert(
        t === null || (stamp(t) && Date.parse(t) <= Date.parse(h.completed)),
      );
    if (c.ok) assert(c.checked && c.last_success === c.checked);
    if (h.cycle_ok) assert(c.ok);
  }
  exact(
    h.citations,
    "date matches",
    "manual",
    "pending",
    "unavailable",
    "date conflict",
  );
  for (const n of Object.values(h.citations))
    assert(Number.isSafeInteger(n) && n >= 0);
  return h;
}
export const health = verifyHealth(json("data/health.json"));

import { validateNotices } from "./notices.mjs";
validateNotices(records, json("data/notices.json"), release);

// Guidance is curated independently of the incident dataset. A CSA bulletin
// alone never creates an incident record.
const advice = json("data/advisories.json");
for (const a of advice) {
  assert([a.published, a.reviewed, a.until].every(validDay));
  assert(
    a.published <= a.reviewed &&
      a.reviewed <= release.compiled &&
      a.reviewed < a.until,
  );
  assert(Date.parse(a.until) - Date.parse(a.reviewed) <= 30 * 86400000);
  if (a.incident) {
    const row = records.find((r) => r.id === a.incident);
    assert(
      row?.sources.some(
        (s) =>
          s.url === a.source &&
          s.published === a.published &&
          s.publisher === a.publisher,
      ),
      "Unverified guidance source",
    );
  } else {
    assert(
      /^https:\/\/www\.csa\.gov\.sg\/alerts-and-advisories\/(?:alerts|advisories)\/[a-z0-9-]+\/$/.test(
        a.source,
      ),
    );
  }
}

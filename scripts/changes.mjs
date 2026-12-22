import { sourceLedger } from "./source-history.mjs";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { esc, listingDate } from "../src/model.js";
import { leadRevision, revisionSummary } from "../src/revision-summary.js";
import { canonicalIncident, origin } from "../src/pages.js";

const hash = (value) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
const updateKey = (r, u) => hash([r.id, u.date, u.source, u.text]);

// Only factual revisions belong in the subscriber feed. Exclude bookkeeping,
// provisional scoring and the updates log (its dated entries appear separately).
const corrections = new Set([
  "organisation",
  "title",
  "summary",
  "status",
  "category",
  "impact",
  "figures",
  "occurred",
  "discovered",
  "notified",
  "disclosed",
  "regulatory",
]);

export function updatesRSS(records, versions, firstSeen) {
  const items = new Map();
  function item(r, kind, key, edition, day, text, source) {
    if (!text || !source?.startsWith("https://") || !versions.has(edition))
      return;
    const { compiled, order } = versions.get(edition);
    const title = day ? `Update on ${day}` : "Record revised";
    const description = `${text} SafeSG edition ${edition} (compiled ${compiled}).`;
    const guid = `urn:safesg:${kind}:${key}`;
    // Dates may have day precision only. RSS pubDate would invent a clock time.
    items.set(guid, {
      order,
      day: day || "",
      guid,
      xml: `<item><title>${esc(r.organisation)} · ${esc(title)}</title><link>${esc(canonicalIncident(r))}</link><guid isPermaLink="false">${guid}</guid><description>${esc(description)}</description><atom:link rel="related" href="${esc(source)}" title="Evidence"/></item>`,
    });
  }
  for (const r of records) {
    for (const u of r.updates || []) {
      if (!u.date) continue;
      const key = updateKey(r, u);
      item(r, "update", key, firstSeen.get(key), u.date, u.text, u.source);
    }
    for (const v of r.revisions || []) {
      if (!corrections.has(v.field)) continue;
      const key = hash([r.id, v.edition, v.reason, v.source]);
      item(
        r,
        "revision",
        key,
        v.edition,
        null,
        revisionSummary(r.id, v),
        v.source,
      );
    }
  }
  const ordered = [...items.values()].sort(
    (a, b) =>
      b.order - a.order ||
      b.day.localeCompare(a.day) ||
      a.guid.localeCompare(b.guid),
  );
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><atom:link href="${origin}updates.xml" rel="self" type="application/rss+xml"/><title>SafeSG · Updates and corrections</title><link>${origin}releases</link><description>Published incident updates and sourced revisions, newest saved edition first.</description>
${ordered.map((e) => e.xml).join("\n")}
</channel></rss>\n`;
}

// buildEditions has verified and unpacked each frozen file. Save transitions
// only. A token recurs if the exact previous value returns in a later edition.
export function buildChanges(editions, output = "dist") {
  const editionChanges = [];
  const initial = new Map();
  const versions = new Map(),
    firstSeen = new Map(),
    tokens = new Map();
  function token(value) {
    const key = hash(value);
    if (!tokens.has(key)) tokens.set(key, tokens.size + 1);
    return tokens.get(key);
  }
  let previous = new Map(),
    latest = [];
  const history = sourceLedger();
  for (const e of [...editions].reverse()) {
    const { records } = JSON.parse(
      fs.readFileSync(path.join(output, e.path, "incidents.json"), "utf8"),
    );
    const noticeFile = path.join(output, e.path, "notices.json");
    // Earlier editions did not publish notice reviews. Missing files are
    // different from a published edition with no review for a given record.
    const reviews = fs.existsSync(noticeFile)
      ? new Map(
          JSON.parse(fs.readFileSync(noticeFile, "utf8")).map(
            ({ id, review }) => [id, review],
          ),
        )
      : null;
    history.observe(e, records);
    latest = records;
    versions.set(e.version, { compiled: e.compiled, order: versions.size });
    const rows = {},
      current = new Map();
    for (const r of records) {
      for (const u of r.updates || []) {
        const key = updateKey(r, u);
        if (!firstSeen.has(key)) firstSeen.set(key, e.version);
      }
      const fingerprint = token(r);
      const { reviewed, ...review } = reviews?.get(r.id) || {};
      const notice = reviews ? token(review) : undefined;
      const prior = previous.get(r.id);
      current.set(r.id, { fingerprint, notice });
      if (prior?.fingerprint === fingerprint && prior.notice === notice)
        continue;
      const lead =
        prior &&
        leadRevision(
          (r.revisions || []).filter((v) => v.edition === e.version),
        );
      const evidence = review.help?.includes("The Straits Times")
        ? review.sources?.find((url) =>
            url.startsWith("https://www.straitstimes.com/"),
          )
        : undefined;
      const fields = {};
      for (const [key, value] of Object.entries(r)) {
        if (!["id", "uuid", "revisions"].includes(key))
          fields[key] = token(value);
      }
      // Omitted fields equal this ID’s first snapshot. A removed field
      // needs its own sentinel to distinguish absence from the original.
      if (!initial.has(r.id)) initial.set(r.id, { ...fields });
      for (const [name, value] of Object.entries(initial.get(r.id))) {
        if (fields[name] === value) delete fields[name];
        else if (!(name in fields)) fields[name] = null;
      }
      rows[r.id] = {
        fingerprint,
        notice,
        ...(review.help && { help: review.help, helpSource: evidence }),
        ...(lead && {
          highlight: {
            field: lead.field,
            text: revisionSummary(r.id, lead),
            source: lead.source,
          },
        }),
        organisation: r.organisation,
        date: listingDate(r),
        basis: r.disclosed ? "Disclosure" : "PDPC publication",
        fields,
      };
    }
    for (const id of previous.keys()) if (!current.has(id)) rows[id] = null;
    editionChanges.push({ version: e.version, rows });
    previous = current;
  }
  return { history, editionChanges, updates: updatesRSS(latest, versions, firstSeen) };
}

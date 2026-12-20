import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import {
  gaps,
  harmGroups,
  harmVersion,
  installHarm,
  scoreBand,
} from "../src/harm-label.js";
import { origin, personalHarmPath } from "../src/pages.js";
import { tableCSV } from "../src/model.js";

export const fingerprint = (r) =>
  createHash("sha256").update(JSON.stringify(r)).digest("hex");

// New and amended records stay visible without carrying forward an assessment
// from different evidence. The same compact rows drive static and dynamic views.
export function prepareHarm(
  records,
  dataset = JSON.parse(fs.readFileSync("data/harm-scores.json", "utf8")),
) {
  assert.equal(dataset.method, harmVersion);
  const rows = {},
    pending = [];
  for (const r of records) {
    const entry = dataset.records[r.id];
    if (!entry || entry.revision !== fingerprint(r)) {
      pending.push(r.id);
      continue;
    }
    const seen = new Set();
    assert(entry.groups.length > 0, r.id);
    rows[r.id] = entry.groups.map(({ group, score, sources, gap }) => {
      assert(
        typeof group === "string" && group.trim() && !seen.has(group),
        r.id,
      );
      seen.add(group);
      assert(
        score === null ? Object.hasOwn(gaps, gap) : scoreBand(score) && !gap,
        r.id,
      );
      assert(
        Array.isArray(sources) &&
          sources.length &&
          sources.every((i) => Number.isInteger(i) && r.sources[i]?.url),
        r.id,
      );
      return [group, score, sources, gap || null];
    });
  }
  installHarm(rows);
  return { rows, pending };
}
export function harmExports(records, release) {
  const { rows, pending } = prepareHarm(records);
  const method = origin + personalHarmPath;
  const groups = records.flatMap((r) =>
    harmGroups(r).map((g) => ({
      incident_id: r.id,
      organisation: r.organisation,
      group: g.group,
      score: g.score,
      band: g.band,
      missing_reason: g.reason,
      sources: g.urls,
    })),
  );
  const data = {
    api_version: 2,
    edition: release.version,
    method_version: harmVersion,
    method,
    groups,
    unscored_records: pending,
  };
  const csv = tableCSV([
    [
      "incident_id",
      "organisation",
      "group",
      "score",
      "band",
      "missing_reason",
      "source_urls",
      "edition",
      "method_version",
      "method",
    ],
    ...groups.map((g) => [
      g.incident_id,
      g.organisation,
      g.group,
      g.score,
      g.band,
      g.missing_reason,
      g.sources.join(" | "),
      release.version,
      harmVersion,
      method,
    ]),
  ]);
  return {
    rows,
    pending,
    files: {
      "harm.csv": csv,
      "api/v2/harm.json": JSON.stringify(data, null, 2) + "\n",
    },
  };
}
export function publishHarm(write, records, release) {
  const { rows, pending, files } = harmExports(records, release);
  if (pending.length)
    console.warn("Harm score review needed for", pending.join(", "));
  for (const [name, bytes] of Object.entries(files)) write(name, bytes);
  return rows;
}

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { records, release } from "../scripts/load.mjs";
import {
  fingerprint,
  prepareHarm,
  publishHarm,
} from "../scripts/harm-scores.mjs";
import {
  gaps,
  harmCoverage,
  harmGroups,
  harmLabel,
  harmVersion,
  installHarm,
  scoreBand,
  scoreLabel,
} from "../src/harm-label.js";
import { tableCSV } from "../src/model.js";

const record = {
  id: "SG-9999",
  sources: [{ url: "https://example.org/a" }, { url: "https://example.org/b" }],
  profile: { severity: "Very high" },
};
const group = { group: "Members", score: 38, sources: [1] };
function dataset(groups = [group]) {
  return {
    method: harmVersion,
    records: { [record.id]: { revision: fingerprint(record), groups } },
  };
}
test.afterEach(() => installHarm({}));

test("Method 0.2 has inclusive score boundaries and no zero or fractional scores", () => {
  assert.equal(harmVersion, "0.2");
  for (const [low, high, band] of [
    [1, 37, "Limited"],
    [38, 62, "Moderate"],
    [63, 87, "High"],
    [88, 100, "Very high"],
  ]) {
    for (let n = low; n <= high; n++) {
      assert.equal(scoreBand(n), band);
      assert.equal(scoreLabel(n), band + " · " + n + "/100");
    }
  }
  for (const n of [null, undefined, 0, -1, 101, 37.5, "38", NaN]) {
    assert.equal(scoreBand(n), null);
    assert.equal(scoreLabel(n), "Insufficient information");
  }
});

test("New or changed evidence clears earlier scores and citation references", () => {
  const data = dataset();
  prepareHarm([record], data);
  assert.equal(harmLabel(record), "Moderate · 38/100");
  assert.deepEqual(harmGroups(record)[0].urls, [record.sources[1].url]);
  const updated = { ...record, sources: [...record.sources].reverse() };
  const added = { ...record, id: "SG-9998" };
  assert.deepEqual(prepareHarm([updated, added], data), {
    rows: {},
    pending: [updated.id, added.id],
  });
  for (const r of [updated, added]) {
    assert.deepEqual(harmGroups(r), []);
    assert.equal(harmCoverage(r), "none");
    assert.equal(harmLabel(r), "Insufficient information");
  }
});

test("A documented gap retains its source and explanation without a score or band", () => {
  for (const gap of ["exposure", "disruption", "details", "scope"]) {
    const data = dataset([{ ...group, score: null, gap }]);
    assert.deepEqual(prepareHarm([record], data).pending, []);
    assert.equal(harmCoverage(record), "none");
    assert.equal(harmLabel(record), "Insufficient information");
    assert.ok(gaps[gap]);
    assert.deepEqual(harmGroups(record), [
      {
        group: group.group,
        score: null,
        band: null,
        reason: gaps[gap],
        urls: [record.sources[1].url],
      },
    ]);
  }
});

test("Preparation rejects invalid scores, ambiguous groups and references outside the incident", () => {
  const invalid = [
    [],
    [group, group],
    [{ ...group, group: " " }],
    ...[null, 0, 101, "38", 37.5].map((score) => [{ ...group, score }]),
    [{ ...group, gap: "scope" }],
    ...["unknown", "toString"].map((gap) => [{ ...group, score: null, gap }]),
    ...[undefined, [], [-1], [0, 2], [0.5], ["1"]].map((sources) => [
      { ...group, sources },
    ]),
  ];
  for (const groups of invalid) {
    assert.throws(
      () => prepareHarm([record], dataset(groups)),
      { code: "ERR_ASSERTION" },
      JSON.stringify(groups),
    );
  }
  assert.throws(() => prepareHarm([record], { ...dataset(), method: "0.1" }), {
    code: "ERR_ASSERTION",
  });
});

test("Score ranges retain both extremes and distinguish partial evidence", () => {
  function show(scores, coverage, label) {
    const groups = scores.map((score, i) => ({
      ...group,
      group: "Group " + i,
      score,
      gap: score === null ? "scope" : null,
    }));
    prepareHarm([record], dataset(groups));
    assert.equal(harmCoverage(record), coverage);
    assert.equal(harmLabel(record), label);
  }
  show([38], "single", "Moderate · 38/100");
  show([null, 95, 95], "partial", "Very high · 95/100 (some people only)");
  show([null, 46, 66], "partial", "46–66/100 (some people only)");
  show([71, 71], "all", "High · 71/100");
  show([100, 90], "all", "90–100/100");
  show([46, 85, 70], "all", "46–85/100");
  show([4, 40, 70, 90], "all", "4–90/100");
});

test("Public CSV and JSON match the register's current groups, cited links, scores and gaps", () => {
  const data = JSON.parse(readFileSync("data/harm-scores.json", "utf8"));
  const files = {};
  const rows = publishHarm(
    (path, text) => {
      files[path] = text;
    },
    records,
    release,
  );
  const api = JSON.parse(files["api/v2/harm.json"]);
  assert.equal(api.api_version, 2);
  assert.equal(api.edition, release.version);
  assert.equal(api.method_version, harmVersion);
  assert.equal(
    api.method,
    "https://breaches.01-digital.com/methodology/personal-harm",
  );
  const pending = [];
  const expected = records.flatMap((r) => {
    const entry = data.records[r.id];
    if (entry?.revision !== fingerprint(r)) {
      pending.push(r.id);
      return [];
    }
    return entry.groups.map((g) => ({
      incident_id: r.id,
      organisation: r.organisation,
      group: g.group,
      score: g.score,
      band: scoreBand(g.score),
      missing_reason: g.gap ? gaps[g.gap] : null,
      sources: g.sources.map((i) => r.sources[i].url),
    }));
  });
  assert.deepEqual(api.unscored_records, pending);
  assert.equal(Object.keys(rows).length, records.length - pending.length);
  assert.deepEqual(api.groups, expected);
  if (
    release.version === "2026-12-19.7" &&
    data.basis_edition === release.version
  ) {
    assert.deepEqual(pending, []);
    assert.equal(Object.keys(rows).length, 412);
    assert.equal(expected.length, 571);
    assert.equal(expected.filter((g) => g.score !== null).length, 327);
  }
  assert.equal(
    files["harm.csv"],
    tableCSV([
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
      ...api.groups.map((g) => [
        g.incident_id,
        g.organisation,
        g.group,
        g.score,
        g.band,
        g.missing_reason,
        g.sources.join(" | "),
        api.edition,
        api.method_version,
        api.method,
      ]),
    ]),
  );
});

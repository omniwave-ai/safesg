import { isDeepStrictEqual } from "node:util";
import { archivedMatches } from "./archive-mark.mjs";
import { checkNewGuidance } from "./guidance.mjs";
import { pendingMarkRetry, verifyMarks } from "./verify-marks.mjs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { records, release, mergedRecords, merges } from "./load.mjs";
import { readFileSync } from "node:fs";
import { loadNotes, validateNotes } from "./incident-context.mjs";
import {
  compare,
  checkCorrections,
  checkVerifiedRelease,
  checkResearchScope,
  checkNewsroomScope,
} from "./compare.mjs";
import { checkHarmChange } from "./harm-release.mjs";
const base = process.argv[2];
assert(/^[a-f0-9]{40}$/.test(base), "Provide the full base commit SHA");
assert(
  process.argv.length === 3 ||
    (process.argv.length === 4 &&
      ["--corrections-only", "--verified-release"].includes(process.argv[3])),
  "Unknown review option",
);
const git = (...args) =>
  execFileSync("git", args, { encoding: "utf8", maxBuffer: 20 * 1024 * 1024 });
const paths = git("ls-tree", "-r", "--name-only", base, "--", "data/incidents/")
  .trim()
  .split("\n");
assert(
  paths.length &&
    paths.every((p) => /^data\/incidents\/SG-[0-9]{4,}\.json$/.test(p)),
  "Base must contain an incident register",
);
const files = git("ls-files", "-z").split("\0");
assert(
  !files.some((p) =>
    /(^|\/)(\.local|\.work|node_modules|dist|\.env(\..*)?)(\/|$)|\.(?:sqlite|sqlite3|db|jsonl|zip|pem|key)$/i.test(
      p,
    ),
  ),
  "Private state or generated files in tracked tree",
);
// Frozen editions are append-only. A corrected dataset needs a new edition.
const snapshots = git(
  "ls-tree",
  "-r",
  "--name-only",
  base,
  "--",
  "data/editions/",
  "data/assessment-editions/",
)
  .trim()
  .split("\n")
  .filter(Boolean);
for (const snapshot of snapshots) {
  assert.equal(
    git("rev-parse", base + ":" + snapshot).trim(),
    git("hash-object", "--", snapshot).trim(),
    "Preserve frozen release " + snapshot,
  );
}
const previous = paths.map((p) => JSON.parse(git("show", base + ":" + p)));
const prior = (file, fallback) =>
  git("ls-tree", "--name-only", base, "--", file).trim()
    ? JSON.parse(git("show", base + ":" + file))
    : fallback;
const formerMerges = prior("data/merges.json", []);
assert.deepEqual(
  merges.slice(0, formerMerges.length),
  formerMerges,
  "Preserve existing redirects",
);
for (const [index, old] of mergedRecords.entries()) {
  const active = previous.find((r) => r.id === old.id);
  assert.deepEqual(
    old,
    active || prior("data/merged/" + old.id + ".json", null),
    old.id + " missing or altered merge history",
  );
  if (index >= formerMerges.length) {
    assert(
      active && merges[index].edition === release.version,
      "Only a current, documented merge may retire an ID",
    );
  }
}
const strict = ["--corrections-only", "--verified-release"].includes(
  process.argv[3],
);
const intake = process.argv[3] === "--verified-release" && !process.env.CI;
if (!intake) await verifyMarks(records);
const priorData = prior("data/harm-scores.json", null);
if (strict) {
  assert.equal(
    git("rev-parse", "HEAD").trim(),
    base,
    "Review changes against the current checkout",
  );
  assert.deepEqual(merges, formerMerges, "Merges need separate review");
  const changed = git("diff", "--no-renames", "--name-only", "-z", base, "--");
  const untracked = git("ls-files", "--others", "--exclude-standard", "-z");
  const files = (changed + untracked).split("\0").filter(Boolean);
  if (process.argv[3] === "--verified-release") {
    const read = (file) => JSON.parse(readFileSync(file, "utf8"));
    const originalIds = new Set(previous.map((r) => r.id));
    const added = records.filter((r) => !originalIds.has(r.id));
    let reviews = {};
    if (added.length) {
      const receipt = read(".local/verified-release.json");
      assert.equal(receipt.base, base, "Stale event comparison");
      assert.equal(receipt.edition, release.version, "Wrong review edition");
      reviews = receipt.additions;
      assert.deepEqual(
        Object.keys(reviews).sort(),
        added.map((r) => r.id).sort(),
        "Check every addition",
      );
    }
    if (files.includes("data/advisories.json"))
      checkNewGuidance(prior("data/advisories.json", []), read("data/advisories.json"));
    const notices = read("data/notices.json");
    checkVerifiedRelease(
      previous,
      records,
      release.version,
      files,
      reviews,
      notices,
    );
    const hosts = read("data/publishers.json");
    const brands = read("src/brands.json");
    const oldHosts = prior("data/publishers.json", []);
    const oldBrands = prior("src/brands.json", {});
    const touched = records.filter((r) =>
      files.includes("data/incidents/" + r.id + ".json"),
    );
    checkNewsroomScope(prior("src/newsroom.json", {}), read("src/newsroom.json"), touched);
    const notes = loadNotes();
    validateNotes(records, notes);
    checkResearchScope(
      touched,
      prior("data/incident-context.json", {}),
      notes,
      prior("data/notice-requests.json", []),
      read("data/notice-requests.json"),
    );
    const oldReviews = prior("src/mark-reviews.json", {});
    const reviewsByName = read("src/mark-reviews.json");
    const retry = pendingMarkRetry(records, oldReviews, oldBrands, release.version);
    const archived = intake ? await archivedMatches(records, oldReviews, oldBrands) : new Map();
    const recovered = (name) => !reviewsByName[name] && (
      (archived.has(name) && isDeepStrictEqual(brands[name], archived.get(name))) ||
      (retry?.organisation === name && brands[name]?.verifiedSite === true &&
       brands[name].incident === retry.id && brands[name].reviewed === release.version.slice(0, 10) &&
       !brands[name].variants && !brands[name].representation)
    );
    for (const name of new Set([
      ...Object.keys(oldReviews),
      ...Object.keys(reviewsByName),
    ]))
      if (!recovered(name) && !touched.some((r) => r.organisation === name))
        assert.deepEqual(
          reviewsByName[name],
          oldReviews[name],
          "Unrelated mark review " + name,
        );
    const oldNotices = prior("data/notices.json", {});
    for (const host of oldHosts)
      assert(hosts.includes(host), "Removed publisher");
    for (const host of hosts)
      assert(
        oldHosts.includes(host) ||
          touched.some((r) =>
            r.sources.some((s) => new URL(s.url).hostname === host),
          ),
        "Unrelated publisher " + host,
      );
    for (const [name, brand] of Object.entries(oldBrands))
      assert.deepEqual(brands[name], brand, "Changed icon " + name);
    for (const name of Object.keys(brands))
      assert(
        Object.hasOwn(oldBrands, name) || recovered(name) ||
          touched.some((r) => r.organisation === name),
        "Unrelated icon " + name,
      );
    for (const key of new Set([
      ...Object.keys(oldNotices),
      ...Object.keys(notices),
    ])) {
      assert(Object.hasOwn(notices, key), "Removed guidance " + key);
      if (!touched.some((r) => r.id === key))
        assert.deepEqual(
          notices[key],
          oldNotices[key],
          "Unrelated notice " + key,
        );
    }
    // Only the trusted release path does online lookup, after the evidence
    // and change scope checks. CI and standalone builds stay offline.
    if (intake) {
      if (added.length || retry || archived.size) {
        const { reviewNewMarks } = await import("./mark-intake.mjs");
        await reviewNewMarks(records, retry ? [...added, retry] : added, release.version, archived);
      } else await verifyMarks(records);
    }
  } else checkCorrections(previous, records, release.version, files);
  // Validate evidence receipts and the release scope before any model call.
  if (!process.env.CI) {
    const { reviewChanges } = await import("./harm-review.mjs");
    const ids = reviewChanges(records, release, previous, priorData);
    console.log("Severity review complete", ids);
  }
}
checkHarmChange({
  previous,
  records,
  priorEdition: prior("data/release.json", {})?.version,
  edition: release.version,
  priorData,
  strict,
});

const stillActive = previous.filter(
  (old) => !merges.some((m) => m.id === old.id),
);
console.log(
  "Incident comparison",
  compare(stillActive, records, release.version),
  "merged",
  previous.length - stillActive.length,
);

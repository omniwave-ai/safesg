import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { records, release, mergedRecords, merges } from "./load.mjs";
import { compare, checkCorrections } from "./compare.mjs";
const base = process.argv[2];
assert(/^[a-f0-9]{40}$/.test(base), "Provide the full base commit SHA");
assert(
  process.argv.length === 3 ||
    (process.argv.length === 4 && process.argv[3] === "--corrections-only"),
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
if (process.argv[3] === "--corrections-only") {
  assert.equal(
    git("rev-parse", "HEAD").trim(),
    base,
    "Review changes against the current checkout",
  );
  assert.deepEqual(merges, formerMerges, "Merges need separate review");
  const changed = git("diff", "--no-renames", "--name-only", "-z", base, "--");
  const untracked = git("ls-files", "--others", "--exclude-standard", "-z");
  checkCorrections(
    previous,
    records,
    release.version,
    (changed + untracked).split("\0").filter(Boolean),
  );
}
const stillActive = previous.filter(
  (old) => !merges.some((m) => m.id === old.id),
);
console.log(
  "Incident comparison",
  compare(stillActive, records, release.version),
  "merged",
  previous.length - stillActive.length,
);

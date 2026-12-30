import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { fileURLToPath } from "node:url";
import { harmVersion } from "../src/harm-label.js";
import {
  assess,
  calculate,
  checkPrior,
  evidencePacket,
  publicGroups,
} from "./harm-assessor.mjs";
import { validateHarmRelease } from "./harm-release.mjs";
import { fingerprint } from "./harm-scores.mjs";
import { unpack } from "./editions.mjs";

const read = (p) => fs.readFileSync(p, "utf8");
const json = (p) => JSON.parse(read(p));
const assessor = fingerprint(
  read(new URL("./harm-assessor.mjs", import.meta.url)),
);

function calibration(path) {
  assert(fs.existsSync(path), "Editorial host required for severity review");
  const stat = fs.lstatSync(path);
  assert(
    stat.isFile() && !(stat.mode & 0o077) && stat.uid === process.getuid(),
    "Keep the editorial calibration owner-only",
  );
  let cfg;
  try {
    cfg = json(path);
  } catch {
    throw Error("Invalid private calibration");
  }
  assert(cfg?.method === harmVersion, "Check calibration version");
  const weights = cfg.relative_weights;
  calculate([0, 0, 0, 0], weights);
  return weights;
}

function atomic(path, value) {
  const temp = path + "." + randomUUID() + ".tmp";
  try {
    fs.writeFileSync(temp, JSON.stringify(value, null, 2) + "\n", {
      flag: "wx",
      mode: 0o600,
      flush: true,
    });
    fs.renameSync(temp, path);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

// Only the event calendar and its revision history can change without a
// fresh reading. Even a source reorder changes the meaning of source indices.
function material(row) {
  const {
    revisions,
    disclosed,
    occurred,
    discovered,
    notified,
    citations,
    ...rest
  } = row;
  return {
    ...rest,
    citations: Object.fromEntries(
      Object.entries(citations || {}).filter(
        ([k]) =>
          !["disclosed", "occurred", "discovered", "notified"].includes(k),
      ),
    ),
  };
}

function recheck(row, old, entry, local, pass, note) {
  const revision = fingerprint(row);
  if (
    old &&
    entry?.revision === fingerprint(old) &&
    isDeepStrictEqual(material(row), material(old))
  )
    return { revision, groups: entry.groups };
  const packet = evidencePacket(row, note);
  const prior = entry?.groups.map((g) => g.group) ?? [];
  const weights = calibration(join(local, "harm-review.json"));
  const key = fingerprint({
    assessor,
    packet,
    method: harmVersion,
    revision,
    prior,
    weights,
  });
  const folder = join(local, "harm-reviews");
  fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
  assert(
    fs.lstatSync(folder).isDirectory(),
    "Invalid private review directory",
  );
  const receipt = join(folder, row.id + "-" + key + ".json");
  const cached = fs.existsSync(receipt);
  const decision = cached ? json(receipt) : assess(packet, pass, prior);
  checkPrior(decision, prior);
  const groups = publicGroups(packet, decision, weights);
  if (!cached) atomic(receipt, decision);
  return { revision, groups };
}

// Start from the committed groups, never a replacement fingerprint supplied
// alongside an edit. Only install the batch when all current records validate.
export function reviewChanges(
  records,
  release,
  previous,
  baseline,
  { root = ".", pass, reassess = [] } = {},
) {
  const local = join(root, ".local"),
    data = join(root, "data");
  const path = join(data, "harm-scores.json"),
    original = read(path),
    current = JSON.parse(original);
  assert(
    baseline.method === harmVersion && current.method === harmVersion,
    "Check harm method",
  );
  const before = new Map(previous.map((row) => [row.id, row]));
  const next = structuredClone(baseline);
  const receipt = join(local, "harm-draft.json");
  const draft = fingerprint([baseline, release.version]);
  const saved = fs.existsSync(receipt) ? json(receipt) : null;
  const ours = saved?.draft === draft && saved.output === fingerprint(current);
  if (ours) reassess = [...new Set([...reassess, ...(saved.reassess || [])])];
  const requested = new Set(reassess);
  for (const id of requested)
    assert(before.has(id) && records.some(row => row.id === id), "Unknown reassessment ID " + id);
  const notesPath = join(data, "incident-context.json");
  const notes = fs.existsSync(notesPath) ? json(notesPath) : {};
  const reviewed = [];
  for (const row of records) {
    const entry = baseline.records[row.id];
    if (!requested.has(row.id) && entry?.revision === fingerprint(row)) continue;
    assert(
      baseline.basis_edition !== release.version,
      "Prepare a new edition before reassessment",
    );
    const updated = recheck(row, requested.has(row.id) ? undefined : before.get(row.id), entry, local, pass, notes[row.id]);
    next.records[row.id] = updated;
    reviewed.push(row.id);
  }
  next.basis_edition = release.version;
  validateHarmRelease(records, release.version, next);
  if (isDeepStrictEqual(next, current)) return reviewed;
  // The editor may revise a draft again before freezing it. Only replace
  // our own previous output for this draft, never another editor's changes.
  assert(
    isDeepStrictEqual(current, baseline) || ours,
    "Reconcile independent assessment edits before review",
  );
  assert(
    !fs.existsSync(join(data, "editions", release.version + ".json.gz")),
    "Cannot amend a frozen edition",
  );
  fs.mkdirSync(local, { recursive: true, mode: 0o700 });
  const lock = join(local, "harm-write.lock");
  fs.writeFileSync(lock, String(process.pid), { flag: "wx", mode: 0o600 });
  try {
    const directory = join(data, "incidents");
    assert(
      read(path) === original &&
      isDeepStrictEqual(fs.existsSync(notesPath) ? json(notesPath) : {}, notes) &&
        isDeepStrictEqual(json(join(data, "release.json")), release) &&
        fs.readdirSync(directory).filter((n) => n.endsWith(".json")).length ===
          records.length &&
        records.every(
          (r) =>
            fingerprint(json(join(directory, r.id + ".json"))) ===
            fingerprint(r),
        ),
      "Register changed during severity review. Retry with current evidence.",
    );
    atomic(receipt, { draft, output: fingerprint(next), reassess: [...requested] });
    atomic(path, next);
  } finally {
    fs.unlinkSync(lock);
  }
  return reviewed;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { records, release } = await import("./load.mjs");
  const baseline = JSON.parse(
    execFileSync("git", ["show", "HEAD:data/harm-scores.json"], {
      encoding: "utf8",
      maxBuffer: 8 * 1024 * 1024,
    }),
  );
  const edition = baseline.basis_edition;
  assert(/^\d{4}-\d\d-\d\d\.[1-9]\d*$/.test(edition));
  const previous = JSON.parse(
    unpack("data/editions/" + edition + ".json.gz").files["incidents.json"],
  ).records;
  const [option, ...reassess] = process.argv.slice(2);
  assert(!option || (option === "--reassess" && reassess.length),
    "Use --reassess followed by all incident IDs in this review");
  const ids = reviewChanges(records, release, previous, baseline, { reassess });
  console.log(
    "Severity review complete",
    records.length,
    "incidents,",
    ids.length,
    "additions or amendments",
    ids.join(" "),
  );
}

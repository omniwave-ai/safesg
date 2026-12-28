import editionDays from "../data/edition-days.json" with { type: "json" };
// Frozen versions use the coverage cutoff in their name. For delayed edits
// use the day the revision was recorded, never the current build clock.
export const editionDay = edition => editionDays[edition.version] ?? edition.compiled;
import fs from "node:fs";
import path from "node:path";
import { gzipSync, gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";

const allowed = new Set([
  "incidents.json",
  "incidents.csv",
  "publications.json",
  "evidence.csv",
  "health.json",
  "geography.csv",
  "impact.csv",
  "intervals.csv",
  "notices.json",
  "revisions.csv",
  "schema.json",
  "disclosures.xml",
]);
const pattern = /^\d{4}-\d\d-\d\d\.[1-9]\d*$/;
const digest = (t) => createHash("sha256").update(t).digest("hex");

export function inspectEdition(files) {
  const manifest = JSON.parse(files["manifest.json"]);
  const { version, sha256 } = manifest;
  assert(pattern.test(version), "Invalid edition number");
  assert.deepEqual(
    Object.keys(files).sort(),
    ["manifest.json", ...Object.keys(sha256)].sort(),
    "Unlisted release file",
  );
  for (const [name, hash] of Object.entries(sha256)) {
    assert(allowed.has(name), "Unknown release file " + name);
    assert.equal(
      digest(files[name]),
      hash,
      version + " checksum mismatch for " + name,
    );
  }
  assert(
    sha256["incidents.csv"] && sha256["schema.json"],
    "Missing register or schema",
  );
  const { release, records } = JSON.parse(files["incidents.json"]);
  assert.deepEqual(manifest, { ...release, records: records.length, sha256 });
  assert.equal(new Set(records.map((r) => r.id)).size, records.length);
  return {
    version,
    records: records.length,
    compiled: manifest.compiled,
    through: manifest.through,
    sha256: digest(files["manifest.json"]),
    path: `releases/${version}/`,
  };
}

// Preserve the exact UTF-8 public exports. Never walk collector directories.
export function readExports(dir) {
  const read = (f) => fs.readFileSync(path.join(dir, f), "utf8");
  const files = { "manifest.json": read("manifest.json") };
  for (const name of Object.keys(JSON.parse(files["manifest.json"]).sha256)) {
    assert(allowed.has(name), "Unexpected export " + name);
    files[name] = read(name);
  }
  return files;
}
export function unpack(file) {
  const files = JSON.parse(
    gunzipSync(fs.readFileSync(file), {
      maxOutputLength: 64 * 1024 * 1024,
    }).toString("utf8"),
  );
  const summary = inspectEdition(files);
  assert.equal(path.basename(file), summary.version + ".json.gz");
  return { files, summary };
}
export function freeze(files, directory = "data/editions") {
  const { version } = inspectEdition(files);
  fs.mkdirSync(directory, { recursive: true });
  const file = path.join(directory, version + ".json.gz");
  if (fs.existsSync(file)) {
    assert.deepEqual(
      unpack(file).files["manifest.json"],
      files["manifest.json"],
      "This edition is frozen. Assign a new release version.",
    );
    return false;
  }
  fs.writeFileSync(file, gzipSync(JSON.stringify(files), { level: 9 }), {
    flag: "wx",
  });
  return true;
}
export function buildEditions(
  current,
  output = "dist",
  directory = "data/editions",
) {
  const currentEdition = inspectEdition(current);
  const list = [];
  const modified = new Map();
  let previous;
  for (const name of fs
    .readdirSync(directory)
    .filter((n) => n.endsWith(".json.gz"))
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))) {
    const { files, summary } = unpack(path.join(directory, name));
    if (summary.version === currentEdition.version)
      assert.equal(
        summary.sha256,
        currentEdition.sha256,
        "Release files changed under a frozen version. Assign a new release version.",
      );
    const rows = new Map(
      JSON.parse(files["incidents.json"]).records.map((r) => [
        r.id,
        JSON.stringify(r),
      ]),
    );
    const changes = previous
      ? {
          added: [...rows.keys()].filter((id) => !previous.has(id)).length,
          revised: [...rows].filter(
            ([id, v]) => previous.has(id) && previous.get(id) !== v,
          ).length,
          removed: [...previous.keys()].filter((id) => !rows.has(id)).length,
        }
      : null;
    // Keep the last observed record change across releases. The first
    // snapshot alone cannot tell us when a page was changed.
    if (previous) {
      for (const [id, content] of rows)
        if (previous.get(id) !== content) modified.set(id, editionDay(summary));
    }
    previous = rows;
    const target = path.join(output, summary.path);
    fs.mkdirSync(target, { recursive: true });
    for (const [filename, bytes] of Object.entries(files))
      fs.writeFileSync(path.join(target, filename), bytes);
    list.unshift({ ...summary, changes });
  }
  fs.mkdirSync(path.join(output, "releases"), { recursive: true });
  fs.writeFileSync(
    path.join(output, "releases/index.json"),
    JSON.stringify(list, null, 2) + "\n",
  );
  // A local preview may not yet have been frozen. Do not backdate its edits.
  const live = new Map(
    JSON.parse(current["incidents.json"]).records.map((r) => [
      r.id,
      JSON.stringify(r),
    ]),
  );
  for (const id of modified.keys())
    if (!live.has(id) || live.get(id) !== previous.get(id)) modified.delete(id);
  return { editions: list, modified };
}

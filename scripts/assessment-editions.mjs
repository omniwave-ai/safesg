import assert from "node:assert/strict";
import fs from "node:fs";
import { join } from "node:path";
import { gzipSync, gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { harmExports } from "./harm-scores.mjs";

// Keep this separate from the incident manifest, which was already frozen
// before the first assessment supplement. Do not infer past ratings from the
// current data or reapply today's thresholds to older editions.
const directory = "data/assessment-editions";
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const files = { "harm.json": "api/v2/harm.json", "harm.csv": "harm.csv" };
function archivePath(dir, edition) {
  assert(/^\d{4}-\d\d-\d\d\.[1-9]\d*$/.test(edition), "Invalid edition");
  return join(dir, edition + ".json.gz");
}

function metadata(manifest, exports) {
  const { version, compiled } = JSON.parse(manifest);
  const api = JSON.parse(exports["harm.json"]);
  assert.equal(api.edition, version, "Wrong assessment edition");
  return {
    edition: version,
    compiled,
    method_version: api.method_version,
    manifest_sha256: digest(manifest),
    sha256: Object.fromEntries(
      Object.keys(files).map((name) => [name, digest(exports[name])]),
    ),
  };
}

function verify(file, manifest) {
  const { info, exports } = JSON.parse(
    gunzipSync(fs.readFileSync(file), { maxOutputLength: 32 * 1024 * 1024 }),
  );
  assert.deepEqual(Object.keys(exports).sort(), Object.keys(files).sort());
  assert.deepEqual(
    info,
    metadata(manifest, exports),
    "Assessment archive mismatch",
  );
  return { info, exports };
}

// Use the same evidence-fingerprint checks as the public build and persist
// only the two approved public exports. A stale build must fail before freeze.
export function prepareSupplement(edition, root = "dist", dir = directory) {
  const { release, records } = JSON.parse(edition["incidents.json"]);
  const path = archivePath(dir, release.version);
  const { files: expected } = harmExports(records, release);
  const exports = {};
  for (const [name, source] of Object.entries(files)) {
    const bytes = fs.readFileSync(join(root, source), "utf8");
    assert.equal(digest(bytes), digest(expected[source]), "Rebuild " + source);
    exports[name] = bytes;
  }
  const manifest = edition["manifest.json"];
  const info = metadata(manifest, exports);
  if (fs.existsSync(path)) {
    assert.deepEqual(
      verify(path, manifest).info,
      info,
      "Use a new edition for changed ratings",
    );
    return () => false;
  }
  return () => {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      path,
      gzipSync(JSON.stringify({ info, exports }), { level: 9 }),
      { flag: "wx" },
    );
    return true;
  };
}

export function indexSupplement(
  edition,
  manifest,
  records,
  root,
  dir = directory,
) {
  const path = archivePath(dir, edition.version);
  if (!fs.existsSync(path)) return null;
  const { info, exports } = verify(path, manifest);
  const data = JSON.parse(exports["harm.json"]);
  const live = join(root, "api/v2/harm.json");
  if (
    fs.existsSync(live) &&
    JSON.parse(fs.readFileSync(live)).edition === edition.version
  )
    for (const [name, source] of Object.entries(files))
      assert.equal(
        digest(fs.readFileSync(join(root, source))),
        info.sha256[name],
        "Frozen assessment changed. Use a new edition.",
      );

  const byId = Map.groupBy(data.groups, (g) => g.incident_id);
  const ids = new Set([...byId.keys(), ...data.unscored_records]);
  assert.equal(ids.size, byId.size + data.unscored_records.length);
  assert.equal(ids.size, records.length);
  for (const r of records) {
    assert(ids.has(r.id), "Missing assessment record " + r.id);
    const sources = new Set(r.sources.map((s) => s.url));
    for (const g of byId.get(r.id) ?? []) {
      assert.equal(g.organisation, r.organisation);
      assert(
        g.sources.length && g.sources.every((url) => sources.has(url)),
        "Missing rating source",
      );
    }
  }
  const target = join(root, edition.path);
  for (const [name, bytes] of Object.entries(exports))
    fs.writeFileSync(join(target, name), bytes);
  fs.writeFileSync(
    join(target, "harm-manifest.json"),
    JSON.stringify(info, null, 2) + "\n",
  );
  return (id) => ({
    edition_compiled: info.compiled,
    method_version: info.method_version,
    method: data.method,
    groups: byId.get(id) ?? [],
  });
}

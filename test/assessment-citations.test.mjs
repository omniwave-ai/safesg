import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import { join } from "node:path";
import test from "node:test";
import { gzipSync, gunzipSync } from "node:zlib";
import {
  indexSupplement,
  prepareSupplement,
} from "../scripts/assessment-editions.mjs";
import { indexEditions } from "../scripts/record-index.mjs";
import { snapshotPath, snapshotResponse } from "../src/snapshot.js";
import { esc } from "../src/model.js";
import { harmExports } from "../scripts/harm-scores.mjs";
import { records, release } from "../scripts/load.mjs";

function fixture(t) {
  const root = fs.mkdtempSync(join(os.tmpdir(), "safesg-supplement-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = join(root, "supplements");
  const edition = {
    version: release.version,
    path: "releases/" + release.version,
  };
  const target = join(root, edition.path);
  const file = join(dir, release.version + ".json.gz");
  const incidents = JSON.stringify({ release, records });
  const manifest = JSON.stringify({
    ...release,
    sha256: {
      "incidents.json": createHash("sha256").update(incidents).digest("hex"),
    },
  });
  const files = {
    "manifest.json": manifest,
    "incidents.json": incidents,
  };
  fs.mkdirSync(target, { recursive: true });
  fs.mkdirSync(join(root, "api/v2"), { recursive: true });
  const { files: outputs } = harmExports(records, release);
  for (const [path, bytes] of Object.entries(outputs))
    fs.writeFileSync(join(root, path), bytes);
  return { root, dir, target, manifest, files, file, edition };
}

test("Freeze preserves the public ratings and their exact edition without changing earlier snapshots", (t) => {
  const { root, dir, target, manifest, files, edition } = fixture(t);
  const current = () => indexSupplement(edition, manifest, records, root, dir);
  assert.equal(current(), null);
  assert.equal(prepareSupplement(files, root, dir)(), true);
  assert.equal(prepareSupplement(files, root, dir)(), false);
  const lookup = current();
  const saved = (name) => fs.readFileSync(join(target, name), "utf8");
  const info = JSON.parse(saved("harm-manifest.json"));
  assert.equal(info.edition, edition.version);
  assert.equal(info.compiled, release.compiled);
  const digest = (data) => createHash("sha256").update(data).digest("hex");
  assert.equal(info.manifest_sha256, digest(manifest));
  for (const [name, source] of [
    ["harm.csv", "harm.csv"],
    ["harm.json", "api/v2/harm.json"],
  ]) {
    assert.equal(info.sha256[name], digest(saved(name)));
    assert.equal(saved(name), fs.readFileSync(join(root, source), "utf8"));
  }
  const api = JSON.parse(saved("harm.json"));
  const byId = Map.groupBy(api.groups, (g) => g.incident_id);
  for (const r of records) {
    assert.deepEqual(lookup(r.id), {
      method_version: api.method_version,
      method: api.method,
      edition_compiled: release.compiled,
      groups: byId.get(r.id) ?? [],
    });
  }
  assert.equal(
    indexSupplement({ version: "2010-01-01.1" }, manifest, records, root, dir),
    null,
  );
  assert.throws(
    () => indexSupplement(edition, manifest + " ", records, root, dir),
    /archive mismatch/,
  );
});

test("Stale or conflicting assessment files cannot overwrite a frozen score", (t) => {
  const { root, dir, manifest, files, file, edition } = fixture(t);
  const prepare = () => prepareSupplement(files, root, dir);
  const install = () => indexSupplement(edition, manifest, records, root, dir);
  const csv = join(root, "harm.csv");
  const original = fs.readFileSync(csv);
  fs.appendFileSync(csv, "\n");
  assert.throws(prepare, /Rebuild harm.csv/);
  assert(!fs.existsSync(file));
  fs.writeFileSync(csv, original);
  prepare()();
  fs.appendFileSync(csv, "\n");
  assert.throws(install, /Frozen assessment changed/);
  fs.writeFileSync(csv, original);
  const item = JSON.parse(gunzipSync(fs.readFileSync(file)));
  item.exports["harm.json"] += "\n";
  fs.writeFileSync(file, gzipSync(JSON.stringify(item)));
  assert.throws(install, /archive mismatch/);
  assert.throws(prepare, /archive mismatch/);
});

test("Every saved record resolves its own exposures, ratings, gaps and sources in one asset read", async (t) => {
  const { root, dir, target, files, edition } = fixture(t);
  for (const [name, bytes] of Object.entries(files))
    fs.writeFileSync(join(target, name), bytes);
  prepareSupplement(files, root, dir)();
  indexEditions([edition], root, dir);
  const api = JSON.parse(fs.readFileSync(join(target, "harm.json")));
  const byId = Map.groupBy(api.groups, (g) => g.incident_id);
  let requests = 0;
  const assets = {
    fetch(request) {
      requests++;
      const { pathname } = new URL(request.url);
      assert.match(pathname, /^\/releases\/by-id\/SG-\d+\.json$/);
      return new Response(fs.readFileSync(join(root, pathname)));
    },
  };
  async function get(path) {
    const res = await snapshotResponse(
      new Request("https://example.org" + path),
      assets,
      snapshotPath.exec(path),
    );
    assert.equal(res.status, 200);
    return res;
  }
  for (const r of records) {
    const path = "/" + edition.path + "/incidents/" + r.id;
    const saved = await (await get(path + ".json")).json();
    assert.deepEqual(saved.record, r);
    const groups = byId.get(r.id) ?? [];
    assert.deepEqual(saved.assessment, {
      edition_compiled: release.compiled,
      method_version: api.method_version,
      method: api.method,
      groups,
    });
    const page = await (await get(path)).text();
    const section = page.split('<section id="harm">')[1].split("</section>")[0];
    assert.equal((section.match(/<li>/g) ?? []).length, groups.length);
    for (const [i, g] of groups.entries()) {
      const line = section.split("<li>")[i + 1].split("</li>")[0];
      assert(line.includes(esc(g.group)), r.id);
      if (g.score == null) assert(line.includes(esc(g.missing_reason)), r.id);
      else
        assert(
          line.includes(esc(g.band)) && section.includes("<dt>"+esc(g.group)+"</dt><dd>"+g.score+"/100</dd>"),
          r.id,
        );
      for (const source of g.sources) {
        const n = r.sources.findIndex((x) => x.url === source) + 1;
        assert(n > 0 && line.includes('href="#source-' + n + '"'), r.id);
        assert(page.includes('id="source-' + n + '"'), r.id);
      }
    }
    if (!groups.length) assert.doesNotMatch(section, /\/100/);
  }
  assert.equal(requests, records.length * 2);
});

test("The six December reassessments change the saved ratings without rewriting incident evidence", (t) => {
  const root = fs.mkdtempSync(join(os.tmpdir(), "safesg-ratings-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const list = ["2026-12-19.9", "2026-12-19.8"].map((version) => {
    const path = "releases/" + version;
    const bundle = JSON.parse(
      gunzipSync(fs.readFileSync("data/editions/" + version + ".json.gz")),
    );
    fs.mkdirSync(join(root, path), { recursive: true });
    for (const file of ["incidents.json", "manifest.json"])
      fs.writeFileSync(join(root, path, file), bundle[file]);
    return { version, path };
  });
  const [latest, earlier] = indexEditions(list, root);
  assert.equal(latest.assessmentChanges, 6);
  assert.equal(earlier.assessmentChanges, null);
  const load = (entry, name) =>
    JSON.parse(fs.readFileSync(join(root, entry.path, name + ".json")));
  const before = load(earlier, "harm"),
    after = load(latest, "harm");
  assert.deepEqual(
    load(latest, "incidents").records,
    load(earlier, "incidents").records,
  );
  const ids = [
    "SG-1283",
    "SG-1286",
    "SG-2013",
    "SG-3093",
    "SG-3395",
    "SG-5130",
  ];
  assert.deepEqual([...before.unscored_records].sort(), ids);
  assert.deepEqual(after.unscored_records, []);
  assert.deepEqual(
    after.groups.filter((g) => !ids.includes(g.incident_id)),
    before.groups,
  );
  const ratings = (id) => after.groups.filter((g) => g.incident_id === id);
  assert.deepEqual(
    ids.map((id) => ratings(id).map((g) => g.score)),
    [[95], [79, 89], [35], [52, 52, 67], [null], [null]],
  );
  assert.match(ratings("SG-1286")[0].group, /Pupils/);
  assert.doesNotMatch(ratings("SG-1286")[0].group, /bank|medical/);
  assert.match(ratings("SG-1286")[1].group, /Staff/);
  for (const id of ids.slice(-2))
    assert.match(ratings(id)[0].missing_reason, /no evidence|do not establish/);
});

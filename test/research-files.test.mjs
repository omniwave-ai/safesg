import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildApi } from "../scripts/api.mjs";
import { records, release, requests, merges } from "../scripts/load.mjs";
import { briefBundle, researchFiles } from "../scripts/research-files.mjs";
import { briefCSV, snapshot } from "../scripts/quarterly.mjs";
import { unpack } from "../scripts/editions.mjs";
import { csv, listingDate } from "../src/model.js";
import { researchSummary } from "../src/public-data.js";

const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
function generate(rows) {
  const files = {};
  researchFiles(
    (k, v) => {
      files[k] = v;
    },
    rows,
    release,
  );
  return files;
}

const files = generate(records);
const manifest = JSON.parse(files["research-manifest.json"]);
const count = records.filter((r) => r.disclosed).length;

// Python's standard CSV and Office package readers provide independent checks.
// Never download anything during a test or modify saved editions.
function python(code, data) {
  const p = spawnSync("python3", ["-B", "-c", code], {
    input: data,
    encoding: "utf8",
    maxBuffer: 8 * 1024 * 1024,
  });
  assert.equal(p.status, 0, p.error?.message || p.stderr);
  return p.stdout.trim();
}

function rowsOf(text) {
  return JSON.parse(
    python(
      `import csv, io, json, sys
print(json.dumps(list(csv.DictReader(io.StringIO(sys.stdin.buffer.read().decode("utf-8-sig"),newline="")))))`,
      text,
    ),
  );
}

test("Research exports pin the untouched source and expose the same population semantics as v1", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "safesg-research-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  buildApi({ records, release, merges, requests }, dir);
  const read = (k) => JSON.parse(readFileSync(join(dir, "api/v1", k)));
  assert.equal(read("index.json").resources.research_csv, "../../research.csv");
  assert.equal(
    read("index.json").resources.research_manifest,
    "../../research-manifest.json",
  );
  assert.equal(manifest.version, release.version);
  assert.equal(manifest.source_sha256, sha(csv(records)));
  assert.equal(manifest.records, records.length);
  assert.deepEqual(Object.keys(manifest.sha256).sort(), [
    "research.R",
    "research.csv",
    "research.md",
    "research.py",
    "research.xlsx",
  ]);
  for (const [name, hash] of Object.entries(manifest.sha256))
    assert.equal(sha(files[name]), hash);
  const api = new Map(read("incidents.json").records.map((r) => [r.id, r]));
  const data = rowsOf(files["research.csv"]);
  const flat = new Map(data.map((item) => [item.id, item]));
  assert.equal(flat.size, records.length);
  assert.equal(data.length, records.length);
  for (const record of records) {
    const row = flat.get(record.id);
    const item = api.get(record.id);
    assert.equal(row.edition, release.version);
    assert.equal(row.listed, listingDate(record));
    assert.equal(
      row.listed_by,
      record.disclosed ? "Public disclosure" : "PDPC publication",
    );
    assert.equal(
      row.listed_source,
      record.disclosed
        ? record.citations.disclosed
        : record.regulatory.publication_url,
    );
    assert.equal(
      row.edition_record,
      "https://breaches.01-digital.com/releases/" +
        release.version +
        "/incidents/" +
        record.id,
    );
    for (const [k, v] of Object.entries(
      researchSummary(record, release.version),
    )) {
      assert.equal(item[k], v);
      assert.equal(
        row[k === "qualifier" ? "people_qualifier" : k],
        String(v ?? ""),
      );
    }
    if (!row.people) {
      assert.ok(row.scale_basis);
      assert.equal(row.people_source, "");
    } else {
      assert.equal(row.people_source, record.profile.scale.source);
    }
  }
  const p = api.get("SG-0001");
  assert.equal(p.people, null);
  assert.equal(p.reported_unit, "sessions");
  assert.equal(p.reported_value, 47820);
  assert.equal(p.reported_qualifier, "exact");
  assert.equal(p.scale_basis, "No distinct people count");
});

test("CSV quotes Unicode, commas, line breaks and formula-like names without changing canonical records", () => {
  const names = ['L’Oréal, "SG"\nPartners', "  =1+2", "\t+1", "-1", "@SUM(A1)"];
  const items = names.map((organisation, i) => ({
    ...records[i],
    organisation,
  }));
  const f = generate(items);
  const flat = rowsOf(f["research.csv"]);
  for (const [i, item] of items.entries()) {
    assert.equal(item.organisation, names[i]);
    assert.equal(
      flat.find((x) => x.id === item.id).organisation,
      (i ? "'" : "") + item.organisation,
    );
  }
  const result = python(
    `import io,sys,zipfile,xml.etree.ElementTree as ET
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as z:
    assert z.testzip() is None
    sheets = {k: ET.fromstring(z.read(k)) for k in z.namelist()}
    data = sheets["xl/worksheets/sheet2.xml"]
    assert not data.findall(".//{*}f")
    assert any(c.text == "  =1+2" for c in data.findall(".//{*}t"))
    assert len(data.findall(".//{*}row")) == 6
    assert len(sheets["xl/worksheets/sheet1.xml"].findall(".//{*}f"))==5
    assert b"External" not in z.read("xl/_rels/workbook.xml.rels")
    print("valid")`,
    f["research.xlsx"],
  );
  assert.equal(result, "valid");
});

test("Pinned Python recount works without network and rejects corrupt input", () => {
  const expected = [
    release.version,
    records.length,
    "incidents,",
    count,
    "disclosures,",
    records.length - count,
    "PDPC fallbacks",
  ].join(" ");
  const result = python(
    `import io,json,sys,urllib.request
m,script,data=json.load(sys.stdin)
responses={m['source']:data.encode('utf-8'),m['edition_manifest']:json.dumps({'version':m['version'],'records':m['records'],'sha256':{'incidents.csv':m['source_sha256']}}).encode('utf-8')}
def download(request, timeout):
    assert request.get_header("User-agent").startswith("SafeSG-Research/")
    return io.BytesIO(responses[request.full_url])
urllib.request.urlopen=download
exec(script,{})
responses[m['source']]+=b' '
try:
    exec(script,{})
except ValueError as e:
    assert "SHA-256 mismatch" in str(e)
else:
    raise AssertionError("Modified edition accepted")`,
    JSON.stringify([manifest, files["research.py"], csv(records)]),
  );
  assert.equal(result, expected);
  for (const term of [
    manifest.source,
    manifest.source_sha256,
    "UTF-8",
    "sha256sum",
    "rows$pdpc_publication",
  ])
    assert.ok(files["research.R"].includes(term));
});

test("Only published briefs produce offline packages with the complete frozen evidence", () => {
  for (const invalid of [
    "2025-Q0",
    "2026-Q3.csv",
    "../data/briefs.json",
    "2099-Q1",
    null,
  ])
    assert.throws(() => briefBundle(invalid), /Unpublished quarterly brief/);
  const briefs = JSON.parse(readFileSync("data/briefs.json"));
  assert.ok(briefs.length);
  for (const { quarter, edition } of briefs) {
    const { files, summary } = unpack("data/editions/" + edition + ".json.gz");
    const report = snapshot(edition, quarter);
    const bundle = briefBundle(quarter);
    assert.equal(sha(bundle), sha(briefBundle(quarter)));
    const name = quarter.toLowerCase() + ".csv";
    const result = JSON.parse(
      python(
        `import hashlib,io,json,sys,zipfile
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as z:
    assert z.testzip() is None
    assert len(z.namelist())==len(set(z.namelist()))
    hashes={k:hashlib.sha256(z.read(k)).hexdigest() for k in z.namelist() if k!="SHA256SUMS"}
    assert z.read("SHA256SUMS").decode()=="".join(hashes[k]+"  "+k+"\\n" for k in sorted(hashes))
    print(json.dumps([hashes,json.loads(z.read("PROVENANCE.json")),z.read("README.txt").decode(),z.read("LICENSE-DATA.txt").decode()]))`,
        bundle,
      ),
    );
    const [hashes, provenance, readme, licence] = result;
    assert.deepEqual(
      Object.keys(hashes).sort(),
      [
        ...Object.keys(files),
        name,
        "LICENSE",
        "LICENSE-DATA.txt",
        "PROVENANCE.json",
        "check_brief.py",
        "README.txt",
      ].sort(),
    );
    for (const [key, bytes] of Object.entries(files))
      assert.equal(hashes[key], sha(bytes));
    assert.equal(hashes[name], sha(briefCSV(report)));
    assert.equal(hashes.LICENSE, sha(readFileSync("LICENSE")));
    assert.equal(
      hashes["check_brief.py"],
      sha(readFileSync("scripts/check_brief.py")),
    );
    assert.ok(licence.includes("CC BY 4.0"));
    assert.ok(
      readme.includes("python3 check_brief.py " + name + " --edition-dir ."),
    );
    assert.equal(provenance.manifest_sha256, summary.sha256);
    assert.equal(provenance.csv_sha256, hashes[name]);
    assert.equal(provenance.script_sha256, hashes["check_brief.py"]);
    assert.equal(provenance.edition, edition);
    assert.equal(provenance.quarter, quarter);
    assert.equal(provenance.listings, report.listings);
    assert.equal(provenance.publications, report.publications);
    assert.deepEqual(provenance.counts, report.counts);
    assert.equal(
      provenance.archive,
      "https://breaches.01-digital.com/" + summary.path,
    );
  }
});

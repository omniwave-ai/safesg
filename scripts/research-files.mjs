import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { crc32, deflateRawSync } from "node:zlib";
import { countLabel, csv, tableCSV } from "../src/model.js";
import { origin } from "../src/pages.js";
import { byLatest, researchSummary } from "../src/public-data.js";
import { unpack } from "./editions.mjs";
import { briefCSV, briefPath, quarterly } from "./quarterly.mjs";

const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");

// The publication list is the only entry point. Never package drafts or a
// directory supplied by the caller. unpack verifies the frozen file allowlist,
// edition name, manifest and bytes before any data enters the ZIP.
export function briefBundle(quarter) {
  const read = (name) => readFileSync(new URL(name, import.meta.url), "utf8");
  const copy = JSON.parse(read("../data/briefs.json")).find(
    (b) => b.quarter === quarter,
  );
  if (!copy) throw Error("Unpublished quarterly brief");
  const { edition } = copy;
  if (!/^\d{4}-\d\d-\d\d\.[1-9]\d*$/.test(edition))
    throw Error("Invalid brief edition");
  const { files, summary } = unpack("data/editions/" + edition + ".json.gz");
  const { records, release } = JSON.parse(files["incidents.json"]);
  const { items, ...counts } = quarterly(records, release, quarter);
  if (
    copy.listings !== counts.listings ||
    copy.disclosures !== counts.disclosures
  )
    throw Error("Brief totals differ from the published edition");

  const name = quarter.toLowerCase() + ".csv";
  const page = origin + briefPath(quarter);
  const archive = origin + summary.path;
  const evidence = briefCSV({ ...counts, items });
  const check = read("check_brief.py");
  const provenance = {
    title: copy.headline,
    publisher: "SafeSG contributors",
    brief: page,
    download: page + ".zip",
    csv: page + ".csv",
    csv_sha256: sha(evidence),
    script: origin + "check_brief.py",
    script_sha256: sha(check),
    archive,
    manifest: archive + "manifest.json",
    manifest_sha256: summary.sha256,
    release_index: origin + "releases/index.json",
    data_license: "CC-BY-4.0",
    code_license: "MIT",
    zone: release.zone,
    ...counts,
  };
  const entries = {
    "README.txt": `SafeSG  |  ${counts.period}  |  Edition ${edition}
${copy.headline}

${copy.analysis}

Reproduce the published result

Extract the entire ZIP into an empty folder. From that folder, run

    python3 check_brief.py ${name} --edition-dir .

On Windows, use py -3 in place of python3. Python 3.9 or later needs no
network connection or extra packages. The script checks incidents.json
against manifest.json, then compares every field and ID in ${name}
with the selection it reconstructs from that edition.

Expected totals

${countLabel(counts.listings, "listing")}, ${countLabel(counts.disclosures, "public disclosure")}, ${countLabel(counts.publications, "distinct PDPC publication")}
${counts.counts.map((c) => `${c.month}    ${countLabel(c.total, "listing")}    ${c.disclosed} by disclosure    ${c.fallbacks} by PDPC date`).join("\n")}

How to interpret the selection

The quarter runs from ${counts.start} through ${counts.end} in Singapore.
In ${name}, filter in_timeline to true and count unique incident IDs.
The listed date uses the first known public disclosure or, when this is
unknown, the principal PDPC publication. For regulator publications,
filter in_publications to true and count distinct pdpc_source URLs.
Incidents disclosed earlier can appear for that publication alone.
Missing dates remain unknown. Public listings measure reporting activity.

The full register in this folder covers the frozen edition's entire history.
Use incidents.json for the records as cited. Record links in the CSV open
the current site, where new evidence may have changed the dates.

Provenance and reuse

Brief     ${page}
Edition   ${archive}manifest.json
Source    ${archive}incidents.json

PROVENANCE.json gives the original URLs, expected counts and hashes.
The original manifest covers the frozen exports. SHA256SUMS covers every
other file in this ZIP, including that manifest. For an offline file check,
run shasum -a 256 -c SHA256SUMS on macOS or sha256sum -c SHA256SUMS on
Linux. For an independent integrity check, compare the manifest's SHA-256
with the entry for ${edition} at ${origin}releases/index.json.

Credit SafeSG contributors, Singapore breach register, ${quarter}, edition
${edition}. Include the edition and licence links and describe any changes.
See LICENSE-DATA.txt for data and documentation and LICENSE for code.
`,
    "LICENSE-DATA.txt": `Copyright © ${release.compiled.slice(0, 4)} SafeSG contributors.

Original SafeSG data, annotations and documentation are licensed under
Creative Commons Attribution 4.0 International (CC BY 4.0).
https://creativecommons.org/licenses/by/4.0/
https://creativecommons.org/licenses/by/4.0/legalcode.en

Credit SafeSG contributors, link to the edition and licence, and indicate
changes. Third-party content remains subject to its owners' terms.
`,
    LICENSE: read("../LICENSE"),
    "PROVENANCE.json": JSON.stringify(provenance, null, 2) + "\n",
    "check_brief.py": check,
    [name]: evidence,
    ...files,
  };
  const sums = Object.keys(entries)
    .sort()
    .map((key) => sha(entries[key]) + "  " + key + "\n")
    .join("");
  return zip({ ...entries, SHA256SUMS: sums });
}

// Keep the immutable edition untouched. The examples pin its original CSV bytes.
export function researchFiles(write, records, release) {
  const { version, through } = release;
  const snapshot = origin + "releases/" + version + "/";
  const source = snapshot + "incidents.csv";
  const checksum = sha(csv(records));
  const rows = [...records].sort(byLatest).map((r) => {
    const { qualifier, ...summary } = researchSummary(r, version);
    return {
      id: r.id,
      organisation: r.organisation,
      edition: version,
      ...summary,
      people_qualifier: qualifier,
      through,
      uuid: r.uuid,
      sector: r.sector,
      title: r.title,
      status: r.status,
      category: r.category,
      occurred: r.occurred,
      discovered: r.discovered,
      notified: r.notified,
      disclosed: r.disclosed,
      notified_pdpc: r.regulatory?.notified_pdpc,
      pdpc_published: r.regulatory?.published,
      listed_source: r.disclosed
        ? r.citations.disclosed
        : r.regulatory?.publication_url,
      pdpc_source: r.regulatory?.publication_url,
      reported_source: r.citations.impact,
      people_source: summary.people == null ? null : r.profile.scale.source,
      population_group: r.geography.population_group,
      exposure: r.profile.exposure,
      actor: r.assessment.actor,
      action: r.assessment.action,
      asset: r.assessment.asset,
      attributes: r.assessment.attributes.join(" | "),
      assessment_source: r.assessment.source,
    };
  });
  const columns = Object.keys(rows[0]);
  const matrix = [columns, ...rows.map((row) => columns.map((k) => row[k]))];
  const files = {
    "research.csv": tableCSV(matrix),
    "research.py": python(snapshot, version, checksum),
    "research.R": rExample(source, version, checksum),
    "research.xlsx": workbook(matrix, rows, version, source, checksum),
    "research.md": readFileSync(new URL("../RESEARCH.md", import.meta.url)),
  };
  const hashes = {};
  for (const [name, bytes] of Object.entries(files)) {
    hashes[name] = sha(bytes);
    write(name, bytes);
  }
  write(
    "research-manifest.json",
    JSON.stringify(
      {
        version,
        through,
        records: rows.length,
        source,
        source_sha256: checksum,
        edition_manifest: snapshot + "manifest.json",
        sha256: hashes,
      },
      null,
      2,
    ) + "\n",
  );
}

function python(snapshot, version, checksum) {
  return `"""Verify a frozen SafeSG CSV and count listing dates. Python 3, standard library."""
import csv
import hashlib
import io
import json
import urllib.request

edition = "${version}"
base = "${snapshot}"
expected = "${checksum}"


def get(name):
    request = urllib.request.Request(base + name, headers={
        "User-Agent": "SafeSG-Research/1.0 (+${origin}research)"
    })
    with urllib.request.urlopen(request, timeout=30) as response:
        return response.read()


manifest = json.loads(get("manifest.json"))
data = get("incidents.csv")
if (manifest["version"] != edition or manifest["sha256"]["incidents.csv"] != expected
        or hashlib.sha256(data).hexdigest() != expected):
    raise ValueError("Edition or SHA-256 mismatch")

rows = list(csv.DictReader(io.StringIO(data.decode("utf-8-sig"), newline="")))
ids = {row["id"] for row in rows}
if not ids or "" in ids or len(ids) != len(rows) or len(rows) != manifest["records"]:
    raise ValueError("Missing or repeated incident ID, or unexpected row count")

for row in rows:
    row["listed"] = row["disclosed"][:10] or row["pdpc_publication"]
    if not row["listed"]:
        raise ValueError("Missing listing date for " + row["id"])
    row["listed_by"] = "Public disclosure" if row["disclosed"] else "PDPC publication"

public = sum(bool(row["disclosed"]) for row in rows)
print(edition, len(rows), "incidents,", public, "disclosures,", len(rows) - public, "PDPC fallbacks")
# Inspect rows by ID. impact_value can measure sessions, accounts or records.
# Keep the unit, qualifier and scope. Never sum these as distinct people.
`;
}

function rExample(source, version, checksum) {
  return `# Run with Rscript research.R. Base R plus a system SHA-256 utility.
# Download bytes unchanged, verify first, then parse all columns as UTF-8 text.
read_edition <- function() {
  path <- tempfile(fileext = ".csv")
  on.exit(unlink(path))
  url <- "${source}"
  expected <- "${checksum}"
  download.file(url, path, mode = "wb", quiet = TRUE)
  file <- shQuote(path)
  if (nzchar(Sys.which("sha256sum"))) {
    output <- system2("sha256sum", file, stdout = TRUE)
  } else if (nzchar(Sys.which("shasum"))) {
    output <- system2("shasum", c("-a", "256", file), stdout = TRUE)
  } else if (nzchar(Sys.which("certutil"))) {
    output <- system2("certutil", c("-hashfile", file, "SHA256"), stdout = TRUE)
  } else {
    stop("Install sha256sum or shasum, or use Windows certutil.")
  }
  if (!any(startsWith(tolower(trimws(output)), expected))) stop("SHA-256 mismatch")
  read.csv(path, encoding = "UTF-8", colClasses = "character",
           na.strings = "", check.names = FALSE)
}

edition <- "${version}"
rows <- read_edition()
stopifnot(nrow(rows) > 0, !anyNA(rows$id), !anyDuplicated(rows$id))
public <- !is.na(rows$disclosed)
rows$listed <- ifelse(public, substr(rows$disclosed, 1, 10), rows$pdpc_publication)
stopifnot(!anyNA(rows$listed))
rows$listed_by <- ifelse(public, "Public disclosure", "PDPC publication")
cat(edition, nrow(rows), "incidents,", sum(public), "disclosures,", sum(!public), "PDPC fallbacks\\n")
# impact_value may count sessions or records. Retain unit, qualifier and scope.
`;
}

// Minimal deterministic Office Open XML package. Only generated formulas live
// in the summary sheet. All source text is literal inline text, even "=...".
const xml = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
function column(n) {
  return (
    (n > 26 ? column(Math.floor((n - 1) / 26)) : "") +
    String.fromCharCode(65 + ((n - 1) % 26))
  );
}
function workbook(matrix, rows, version, source, checksum) {
  const ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const rel =
    "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const cols = matrix[0];
  const range = (field) => {
    const letter = column(cols.indexOf(field) + 1);
    return `Data!${letter}2:${letter}${matrix.length}`;
  };
  const publicCount = rows.filter((r) => r.disclosed).length;
  const guide = [
    ["SafeSG", "Singapore data breaches", "Research edition " + version],
    ["Measure", "Incident count", "Interpretation"],
    [
      "All listings",
      { f: "COUNTA(" + range("id") + ")", v: rows.length },
      "Each ID appears once. The formulas count all rows, including hidden ones.",
    ],
    [
      "Public disclosures",
      {
        f: "COUNTIF(" + range("listed_by") + ',"Public disclosure")',
        v: publicCount,
      },
      "A source dates the first known public account.",
    ],
    [
      "PDPC fallbacks",
      {
        f: "COUNTIF(" + range("listed_by") + ',"PDPC publication")',
        v: rows.length - publicCount,
      },
      "The regulator published an outcome. Public disclosure timing is unknown.",
    ],
    [
      "No assessed headcount",
      {
        f: "COUNTBLANK(" + range("people") + ")",
        v: rows.filter((r) => r.people == null).length,
      },
      "Read scale_basis for missing counts, limits and separate groups.",
    ],
    [
      "Row check",
      { f: "B4+B5-B3", v: 0 },
      "Zero means the two date categories account for every listing.",
    ],
    [],
    [
      "Use the Data tab",
      "Filter by listed",
      "Keep reported units, qualifiers and scope with each figure.",
    ],
    [
      "Population",
      "People may overlap",
      "A Singapore service can include customers who live overseas.",
    ],
    [
      "Cite a record",
      "Use edition_record",
      "Credit SafeSG contributors under CC BY 4.0 and describe changes.",
    ],
    ["Frozen source CSV", "UTF-8", source],
    ["Source SHA-256", "Before import", checksum],
    [
      "Verify the count",
      "research.py or research.R",
      "Run either companion example against the original CSV and compare rows 3–5.",
    ],
  ];
  function sheet(data, widths, filter = false) {
    const cells = data
      .map((values, i) => {
        const style = i === 0 ? 1 : !filter && i === 1 ? 2 : 0;
        const body = values
          .map((v, j) => {
            if (v == null) return "";
            const ref = column(j + 1) + (i + 1);
            if (!filter && typeof v === "object")
              return `<c r="${ref}" s="3"><f>${xml(v.f)}</f><v>${v.v}</v></c>`;
            if (typeof v === "number") return `<c r="${ref}"><v>${v}</v></c>`;
            return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
          })
          .join("");
        return `<row r="${i + 1}" ht="${i ? 20 : 30}" customHeight="1">${body}</row>`;
      })
      .join("");
    const sizes = widths
      .map(
        (w, i) =>
          `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`,
      )
      .join("");
    return `<worksheet xmlns="${ns}">
      <sheetViews><sheetView workbookViewId="0" showGridLines="${filter ? 1 : 0}"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
      <cols>${sizes}</cols><sheetData>${cells}</sheetData>
      ${filter ? `<autoFilter ref="A1:${column(cols.length)}${matrix.length}"/>` : ""}
    </worksheet>`;
  }
  const widths = cols.map((k) =>
    /source|record/.test(k)
      ? 50
      : /organisation|title|basis|group/.test(k)
        ? 38
        : Math.max(19, k.length + 5),
  );
  const links = (entries) =>
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${entries.map(([type, target], i) => `<Relationship Id="rId${i + 1}" Type="${rel}/${type}" Target="${target}"/>`).join("")}</Relationships>`;
  const content =
    "application/vnd.openxmlformats-officedocument.spreadsheetml.";
  return zip({
    "[Content_Types].xml": `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
       <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
       <Override PartName="/xl/workbook.xml" ContentType="${content}sheet.main+xml"/>
       <Override PartName="/xl/styles.xml" ContentType="${content}styles+xml"/>
       <Override PartName="/xl/worksheets/sheet1.xml" ContentType="${content}worksheet+xml"/>
       <Override PartName="/xl/worksheets/sheet2.xml" ContentType="${content}worksheet+xml"/>
    </Types>`,
    "_rels/.rels": links([["officeDocument", "xl/workbook.xml"]]),
    "xl/workbook.xml": `<workbook xmlns="${ns}" xmlns:r="${rel}"><sheets><sheet name="Check" sheetId="1" r:id="rId1"/><sheet name="Data" sheetId="2" r:id="rId2"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": links([
      ["worksheet", "worksheets/sheet1.xml"],
      ["worksheet", "worksheets/sheet2.xml"],
      ["styles", "styles.xml"],
    ]),
    "xl/styles.xml": `<styleSheet xmlns="${ns}">
      <fonts count="3"><font><sz val="11"/><color rgb="FF182840"/><name val="Calibri"/></font><font><b/><sz val="12"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FF174FAD"/><name val="Calibri"/></font></fonts>
      <fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
      <fill><patternFill patternType="solid"><fgColor rgb="FF174FAD"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8F1FF"/></patternFill></fill></fills>
      <borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
      <cellXfs count="4">${[
        [0, 0],
        [1, 2],
        [2, 3],
        [2, 0],
      ]
        .map(
          ([font, fill]) =>
            `<xf numFmtId="0" xfId="0" fontId="${font}" fillId="${fill}" borderId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf>`,
        )
        .join("")}</cellXfs>
      <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    "xl/worksheets/sheet1.xml": sheet(guide, [29, 31, 96]),
    "xl/worksheets/sheet2.xml": sheet(matrix, widths, true),
  });
}

// Known ASCII paths, raw DEFLATE, fixed DOS date. No extra build dependency.
export function zip(entries) {
  const parts = [],
    directory = [];
  let offset = 0;
  for (const [name, value] of Object.entries(entries)) {
    const bytes = Buffer.from(value),
      compressed = deflateRawSync(bytes);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(8, 8);
    header.writeUInt16LE(33, 12);
    header.writeUInt32LE(crc32(bytes), 14);
    header.writeUInt32LE(compressed.length, 18);
    header.writeUInt32LE(bytes.length, 22);
    header.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50);
    central.writeUInt16LE(20, 4);
    header.copy(central, 6, 4);
    central.writeUInt32LE(offset, 42);
    parts.push(header, Buffer.from(name), compressed);
    directory.push(central, Buffer.from(name));
    offset += header.length + name.length + compressed.length;
  }
  const index = Buffer.concat(directory),
    end = Buffer.alloc(22),
    n = Object.keys(entries).length;
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(n, 8);
  end.writeUInt16LE(n, 10);
  end.writeUInt32LE(index.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, index, end]);
}

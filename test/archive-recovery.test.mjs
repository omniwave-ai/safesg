import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createCanvas } from "@napi-rs/canvas";
import { archivedMatches } from "../scripts/archive-mark.mjs";
import { verifyMarks } from "../scripts/verify-marks.mjs";
import { markFor } from "../src/marks.js";
import { brand } from "../src/reading.js";
import icons from "../src/brands.json" with { type: "json" };
import { records } from "../scripts/load.mjs";

test("Everlast group identity applies only to the incident its dated page corroborates", async () => {
  const row = records.find((r) => r.id === "SG-5130");
  const name = row.organisation;
  const image = icons[name];
  assert.equal(image.representation.kind, "group");
  assert.match(brand(row), /title="Everlast group of companies"/);
  assert(!markFor(icons, name, "SG-9999"));
  for (const change of [
    { kind: "service" },
    { basis: "" },
    { kind: "contractor" },
  ]) {
    const mark = {
      ...image,
      representation: { ...image.representation, ...change },
    };
    await assert.rejects(
      verifyMarks([row], { [name]: mark }, {}),
      /Unverified group or service/,
    );
  }
});

test("Only a verified local recovery for the matching archive page, service and period is eligible", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "safesg-marks-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const id = "SG-9999",
    organisation = "Example Co";
  const row = {
    id,
    organisation,
    occurred: "2018-05-09",
    related: ["Example Service"],
  };
  const reviews = {
    [organisation]: { reviewed: "2026-12-30", incidents: [id] },
  };
  const page =
    "https://web.archive.org/web/20180425130408/http://www.example.com:80/";
  const source =
    "https://web.archive.org/web/20180503100000id_/https://example.com/img/logo.png";
  const canvas = createCanvas(64, 64);
  canvas.getContext("2d").fillRect(4, 4, 31, 32);
  const bytes = canvas.toBuffer("image/png");
  const receipt = {
    id,
    organisation,
    outcome: "verified",
    reviewed: "2026-12-31",
    page,
    source,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    representation: {
      kind: "service",
      name: "Example Service",
      basis:
        "The published decision identifies the operator and affected service.",
    },
    notes: "Private review material",
  };
  const load = (changes = {}, capture = { page }) => {
    writeFileSync(
      join(dir, "captures.json"),
      JSON.stringify({ [id]: capture }),
    );
    writeFileSync(
      join(dir, id + ".json"),
      JSON.stringify({ ...receipt, ...changes }),
    );
    return archivedMatches([row], reviews, {}, dir);
  };
  assert.equal((await load()).size, 0);
  writeFileSync(join(dir, id + ".png"), bytes);
  const result = (await load({}, { page, source })).get(organisation);
  assert.equal(result.incident, id);
  assert.equal(result.representation.name, "Example Service");
  assert(!JSON.stringify(result).includes("Private review"));
  assert.deepEqual(result, (await load()).get(organisation));
  for (const changes of [
    { outcome: "access limited" },
    { sha256: "wrong" },
    { organisation: "Other Co" },
    { page: page + "other" },
    { source: source.replace("20180503", "20250503") },
    { source: source.replace("example.com", "example.net") },
    { representation: { ...receipt.representation, name: "Another Service" } },
  ])
    assert.equal((await load(changes)).size, 0);
  assert.equal((await load({}, { page, source: source + "x" })).size, 0);
  assert.equal(
    (await archivedMatches([row], reviews, { [organisation]: result }, dir))
      .size,
    0,
  );
});

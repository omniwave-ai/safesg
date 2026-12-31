// Runs only on the editorial host, after verification of the proposed incident.
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { createHash } from "node:crypto";
import { markFor } from "../src/marks.js";
import { verifyMarks } from "./verify-marks.mjs";

function search({ organisation, sector, sources }) {
  // Only a named first-party publisher can establish a domain directly.
  const confirmed = sources
    .filter((s) => s.publisher === organisation)
    .map((s) => s.url);
  return JSON.parse(
    execFileSync("python3", ["-B", "collectors/organisation_mark.py"], {
      input: JSON.stringify({ organisation, sector, confirmed }),
      timeout: 165000,
      maxBuffer: 1024 * 1024,
    }),
  );
}
const site = (url) => new URL(url).hostname.replace(/^www\./, "");
async function artwork(candidate, library, day, record) {
  const { page, source, reference, image } = candidate;
  if (
    ![page, source, reference].every(
      (v) => typeof v === "string" && v.startsWith("https://"),
    ) ||
    site(page) !== site(source) ||
    (site(reference) === site(page) &&
      !record.sources?.some(s => s.publisher === record.organisation && s.url === reference)) ||
    !new URL(source).pathname.toLowerCase().endsWith(".png")
  )
    return;
  const bytes = Buffer.from(image, "base64");
  if (
    bytes.length > 450000 ||
    bytes.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a" ||
    Math.max(bytes.readUInt32BE(16), bytes.readUInt32BE(20)) > 1536
  )
    return;
  const img = await loadImage(bytes);
  const ratio = Math.min(1, 256 / Math.max(img.width, img.height));
  const c = createCanvas(
    Math.round(img.width * ratio),
    Math.round(img.height * ratio),
  );
  const ctx = c.getContext("2d");
  ctx.drawImage(img, 0, 0, c.width, c.height);
  // Reject white, invisible or essentially solid artwork on the light background.
  const { data } = ctx.getImageData(0, 0, c.width, c.height);
  let ink = 0;
  const colours = new Set();
  for (let i = 0; i < data.length; i += 4) {
    const rgb = [0, 1, 2].map(
      (k) => 255 - Math.round(((255 - data[i + k]) * data[i + 3]) / 255),
    );
    if (Math.min(...rgb) < 190) ink++;
    colours.add(rgb.map((v) => v >> 5).join(""));
  }
  if (ink < c.width * c.height * 0.015 || colours.size < 2) return;
  const icon = c.toDataURL("image/png");
  for (const existing of Object.values(library)) {
    for (const other of [existing, ...(existing.variants ?? [])])
      if (other.source === source || other.icon === icon) return;
  }
  return { page, source, icon, reviewed: day };
}

export async function checkAdditions(
  records,
  added,
  edition,
  library,
  reviews,
  receipts,
  lookup = search,
) {
  for (const r of added) {
    const { organisation: name, id } = r;
    const key = createHash("sha256")
      .update(
        JSON.stringify([
          edition,
          id,
          name,
          r.sector,
          r.disclosed,
          r.occurred,
          r.sources?.map((s) => [s.publisher, s.url]),
        ]),
      )
      .digest("hex");
    const row = Object.hasOwn(reviews, name) ? reviews[name] : undefined;
    const existing = markFor(library, name, id);
    if (existing) {
      if (receipts[id]?.key !== key)
        receipts[id] = {
          key,
          status: "existing-artwork",
          source: existing.source,
        };
      continue;
    }
    // Preserve an explicit editorial decision while still finding candidates privately.
    const manual = row?.reviewed && row.incidents.includes(id);
    if (manual && receipts[id]?.key === key) continue;
    if (
      row?.pending_since &&
      row.incidents.includes(id) &&
      receipts[id]?.key === key
    )
      continue;
    let result, mark;
    const day = edition.slice(0, 10);
    try {
      // SPF requires written permission for its crest. Do not treat a
      // successful download as permission to republish it.
      result = name === "Singapore Police Force"
        ? { status: "restricted-artwork", reference: "https://www.police.gov.sg/terms-of-use" }
        : await lookup(r);
      if (result.status === "matched") {
        // A present-day site alone cannot vouch for earlier identities.
        const anchor = r.occurred || r.disclosed?.slice(0, 10);
        const age = (Date.parse(day) - Date.parse(anchor)) / 86400000;
        if (
          manual ||
          !(age >= 0 && age <= 365) ||
          Object.hasOwn(library, name) ||
          records.some(
            (other) => other.organisation === name && other.id !== id,
          )
        )
          result.status = "needs-historical-review";
        else {
          mark = await artwork(result, library, day, r);
          if (mark) {
            mark.incident = id;
            mark.verifiedSite = true;
            await verifyMarks([r], { [name]: mark }, {});
          } else result.status = "unsuitable-artwork";
        }
      }
    } catch (e) {
      mark = undefined;
      result = { status: "lookup-unavailable", error: e.code || e.name };
    }
    const { status, reference, page, source, candidates, error } = result;
    receipts[id] = { key, status, reference, page, source, candidates, error };
    if (manual) continue;
    if (mark) {
      library[name] = mark;
      delete reviews[name];
    } else {
      reviews[name] = {
        pending_since: row?.pending_since || day,
        incidents: [...new Set([...(row?.incidents ?? []), id])],
        reason:
          "The automatic check could not confirm an official logo for this case.",
      };
    }
  }
  await verifyMarks(records, library, reviews);
}

export async function reviewNewMarks(records, added, edition) {
  const read = (f) => JSON.parse(fs.readFileSync(f));
  const art = "src/brands.json",
    log = "src/mark-reviews.json",
    receipt = ".local/mark-checks.json";
  const library = read(art),
    reviews = read(log),
    receipts = fs.existsSync(receipt) ? read(receipt) : {};
  await checkAdditions(records, added, edition, library, reviews, receipts);
  for (const [file, obj] of [
    [art, library],
    [log, reviews],
    [receipt, receipts],
  ]) {
    const data = JSON.stringify(obj, null, 2) + "\n";
    if (fs.existsSync(file) && fs.readFileSync(file, "utf8") === data) continue;
    const tmp = file + "." + process.pid + ".tmp";
    fs.writeFileSync(tmp, data, {
      flag: "wx",
      mode: file === receipt ? 0o600 : 0o644,
    });
    fs.renameSync(tmp, file);
  }
  for (const r of added)
    console.log(
      "Organisation artwork",
      r.id,
      receipts[r.id]?.status || "reviewed initials",
    );
}

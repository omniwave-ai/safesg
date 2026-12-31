// Editor-only lookup. No network access from builds or reader pages.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { verifyMarks } from "./verify-marks.mjs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { records } from "./load.mjs";

export function anchor(r, override) {
  const day =
    override ||
    r.occurred ||
    r.discovered ||
    r.notified ||
    r.regulatory?.notified_pdpc ||
    r.disclosed ||
    r.regulatory?.published;
  assert(
    day && new Date(day).toISOString().slice(0, 10) === day,
    "Supply a documented YYYY-MM-DD",
  );
  return day;
}

export function windowFor(day, stamp) {
  assert(/^\d{14}$/.test(stamp));
  const date = stamp.slice(0, 8);
  for (const months of [6, 24]) {
    const limit = (sign) => {
      const d = new Date(day);
      const m = d.getUTCMonth() + sign * months;
      const last = new Date(
        Date.UTC(d.getUTCFullYear(), m + 1, 0),
      ).getUTCDate();
      d.setUTCMonth(m, Math.min(last, d.getUTCDate()));
      return d.toISOString().slice(0, 10).replaceAll("-", "");
    };
    if (date >= limit(-1) && date <= limit(1)) return months;
  }
  throw Error("Outside two years. Check the date and original domain.");
}
function publicURL(value) {
  const u = new URL(value);
  assert(
    ["http:", "https:"].includes(u.protocol) &&
      !u.username &&
      !u.password &&
      !u.hash,
    "Use a public URL",
  );
  return u.href;
}
async function archive(url) {
  for (let redirects = 0; redirects < 6; redirects++) {
    assert(
      ["https://archive.org", "https://web.archive.org"].includes(
        new URL(url).origin,
      ),
    );
    const res = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(30000),
    });
    if (res.status >= 300 && res.status < 400 && res.headers.has("location")) {
      await res.body?.cancel();
      url = new URL(res.headers.get("location"), url).href;
      continue;
    }
    assert(
      res.ok,
      "Archive request failed: HTTP " + res.status + ". Retry later.",
    );
    return res;
  }
  throw Error("Too many archive redirects");
}
async function lookup([id, page, asset, override]) {
  const r = records.find((r) => r.id === id);
  assert(
    r && page,
    "Usage: node scripts/archive-mark.mjs SG-1234 PAGE_URL [IMAGE_URL|-] [YYYY-MM-DD]",
  );
  const date = anchor(r, override);
  const query = new URL("https://archive.org/wayback/available");
  query.search = new URLSearchParams({
    url: publicURL(page),
    timestamp: date.replaceAll("-", ""),
  });
  const closest = (await (await archive(query)).json()).archived_snapshots
    ?.closest;
  assert(
    closest?.available,
    "No indexed page returned for this URL. Check alternative historical domains.",
  );
  const snapshot = closest.url.replace(/^http:/, "https:");
  assert(
    snapshot.startsWith(
      "https://web.archive.org/web/" + closest.timestamp + "/",
    ),
  );
  const info = {
    organisation: r.organisation,
    incident: id,
    anchor: date,
    page: snapshot,
    pageWindowMonths: windowFor(date, closest.timestamp),
  };
  console.log(info);
  if (!asset || asset === "-") return;
  const image = await archive(
    "https://web.archive.org/web/" +
      closest.timestamp +
      "id_/" +
      publicURL(asset),
  );
  const stamp = new URL(image.url).pathname.match(/^\/web\/(\d{14})id_\//)?.[1];
  const imageWindowMonths = windowFor(date, stamp);
  assert(
    /^image\/(png|jpeg|gif|webp|x-icon|vnd.microsoft.icon)\b/.test(
      image.headers.get("content-type"),
    ),
    "Expected raster artwork",
  );
  const chunks = [];
  let size = 0;
  for await (const chunk of image.body) {
    size += chunk.length;
    assert(size <= 5 * 1024 * 1024, "Artwork exceeds 5 MB");
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  const img = await loadImage(bytes);
  assert(img.width && img.height);
  const dest = ".local/marks/" + id + "-" + stamp;
  await mkdir(".local/marks", { recursive: true });
  await writeFile(dest + ".png", imgToPNG(img));
  await writeFile(
    dest + ".json",
    JSON.stringify({ ...info, source: image.url, imageWindowMonths }, null, 2) +
      "\n",
  );
  console.log("Inspect artwork and verify ownership before approval:", dest);
}
function imgToPNG(img) {
  const canvas = createCanvas(img.width, img.height);
  canvas.getContext("2d").drawImage(img, 0, 0);
  return canvas.toBuffer("image/png");
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  lookup(process.argv.slice(2)).catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });

// The desk can recover a previously reviewed exception on a later data release.
// Only accept a checked PNG paired with the original, dated capture and case.
export async function archivedMatches(
  rows,
  reviews,
  library,
  directory = ".local/logo-followup",
) {
  const matches = new Map();
  const read = async (file) =>
    JSON.parse(await readFile(directory + "/" + file));
  let captures;
  try {
    captures = await read("captures.json");
  } catch (error) {
    if (error.code !== "ENOENT")
      console.warn("Could not read the archive worklist");
    return matches;
  }
  for (const row of rows) {
    const { id, organisation: name } = row;
    const capture = captures?.[id],
      review = reviews[name];
    if (
      !capture ||
      !review?.reviewed ||
      library[name] ||
      review.incidents.length !== 1 ||
      review.incidents[0] !== id ||
      rows.some((r) => r.id !== id && r.organisation === name)
    )
      continue;
    try {
      const receipt = await read(id + ".json");
      if (receipt.outcome !== "verified") continue;
      const { page, source, representation, reviewed } = receipt;
      assert(
        receipt.id === id &&
          receipt.organisation === name &&
          page === capture.page,
      );
      assert(!capture.source || source === capture.source);
      const day = anchor(row, capture.anchor);
      const host = (url) => {
        const m =
          /^https:\/\/web\.archive\.org\/web\/(\d{14})(?:id_)?\/(https?:\/\/.+)$/.exec(
            url,
          );
        assert(m);
        windowFor(day, m[1]);
        return new URL(publicURL(m[2])).hostname.replace(/^www\./, "");
      };
      assert.equal(host(page), host(source));
      const bytes = await readFile(directory + "/" + id + ".png");
      assert(
        bytes.length <= 450000 &&
          bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a",
      );
      assert(Math.max(bytes.readUInt32BE(16), bytes.readUInt32BE(20)) <= 1536);
      assert.equal(
        createHash("sha256").update(bytes).digest("hex"),
        receipt.sha256,
      );
      const mark = {
        incident: id,
        page,
        source,
        reviewed,
        icon: "data:image/png;base64," + bytes.toString("base64"),
      };
      if (representation) {
        const { kind, name, basis } = representation;
        mark.representation = { kind, name, basis };
      }
      await verifyMarks([row], { [name]: mark }, {});
      matches.set(name, mark);
    } catch (error) {
      if (error.code !== "ENOENT")
        console.warn("Skipped unverified archive artwork", id);
    }
  }
  return matches;
}

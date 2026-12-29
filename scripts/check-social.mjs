// Check the actual exported pixels, including the empty gutters between content areas.
import fs from "node:fs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { records } from "./load.mjs";
const ctx = createCanvas(1200, 630).getContext("2d");
const errors = [];
for (const { id } of records) {
  const html = fs.readFileSync("dist/incidents/" + id + ".html", "utf8");
  const url = html.match(/property="og:image" content="([^"]+)"/)?.[1];
  assert(
    url && html.includes('name="twitter:image" content="' + url + '"'),
    id,
  );
  const path = new URL(url).pathname,
    bytes = fs.readFileSync("dist" + path);
  assert.equal(
    path,
    "/social/" +
      id +
      "-" +
      createHash("sha256").update(bytes).digest("hex").slice(0, 12) +
      ".png",
  );
  const img = await loadImage(bytes);
  assert.deepEqual([img.width, img.height], [1200, 630], id);
  ctx.clearRect(0, 0, 1200, 630);
  ctx.drawImage(img, 0, 0);
  const px = ctx.getImageData(0, 0, 1200, 630).data;
  let logo = 0,
    brand = 0,
    art = 0,
    date = 0,
    name = 0,
    title = 0,
    gutter = 0;
  for (let y = 0; y < 630; y++)
    for (let x = 0; x < 1200; x++) {
      const i = (y * 1200 + x) * 4;
      if (px[i + 3] !== 255) throw Error(id + " transparent");
      if (px[i] > 211 && px[i + 1] > 211 && px[i + 2] > 211) continue;
      if (
        x < 36 ||
        x >= 1188 ||
        y < 30 ||
        y >= 606 ||
        (x >= 718 && x < 740) ||
        (y >= 101 && y < 110 && x < 718) ||
        (y >= 533 && y < 546)
      )
        gutter++;
      if (
        x >= 60 &&
        x < 162 &&
        y >= 110 &&
        y < 292 &&
        Math.min(px[i], px[i + 1], px[i + 2]) < 185
      )
        logo++;
      if (x >= 740) art++;
      else if (y < 100) brand++;
      else if (y >= 546) date++;
      else if (px[i] > 130 && px[i + 1] < 90 && x > 215) name++;
      else if (px[i] < 70 && px[i + 1] < 100 && y > 300) title++;
    }
  if (
    logo < 300 ||
    gutter ||
    brand < 1000 ||
    name < 150 ||
    title < 1500 ||
    art < 5000 ||
    date < 1000
  )
    errors.push({ id, logo, gutter, brand, name, title, art, date });
}
assert.deepEqual(errors, []);
console.log(
  records.length +
    " incident covers passed metadata, size, hash, margins, text and artwork checks",
);

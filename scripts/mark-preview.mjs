// Show the verifier the same light background and size readers get. A separate
// process decodes the bounded PNGs, so a failed decoder can't end a release.
import fs from "node:fs";
import { createCanvas, loadImage } from "@napi-rs/canvas";
const files = process.argv.slice(2);
const sheet = createCanvas(360, files.length * 170);
const ctx = sheet.getContext("2d");
ctx.fillStyle = "white";
ctx.fillRect(0, 0, sheet.width, sheet.height);
for (const [index, file] of files.entries()) {
  const img = await loadImage(fs.readFileSync(file));
  const y = 85 + index * 170;
  ctx.fillStyle = "black";
  ctx.font = "bold 18px sans-serif";
  ctx.fillText(String(index), 10, y);
  for (const [x, bound] of [
    [165, 240],
    [325, 30],
  ]) {
    const ratio = Math.min(
      bound / img.width,
      Math.min(bound, 148) / img.height,
    );
    const w = img.width * ratio,
      h = img.height * ratio;
    ctx.drawImage(img, x - w / 2, y - h / 2, w, h);
  }
}
process.stdout.write(sheet.toBuffer("image/png"));

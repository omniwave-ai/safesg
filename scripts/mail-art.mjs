// Stable email image URLs survive the site's hashed asset rotation.
// Use the reader's approved illustrations as PNG for older mail clients.
import fs from "node:fs";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { mailSectors } from "../src/alerts-mail.js";

export async function buildMailArt(dir) {
  fs.mkdirSync(dir + "mail", { recursive: true });
  for (const [name, file] of [
    ["envelope", "feature-1-448"],
    ...mailSectors.map((sector, i) => [
      sector.toLowerCase().replaceAll(" ", "-"),
      i,
    ]),
  ]) {
    const canvas = createCanvas(192, 192);
    const image = await loadImage(
      fs.readFileSync("src/design/plates/" + file + ".webp"),
    );
    canvas.getContext("2d").drawImage(image, 0, 0, 192, 192);
    fs.writeFileSync(
      dir + "mail/" + name + ".png",
      canvas.toBuffer("image/png"),
    );
  }
}

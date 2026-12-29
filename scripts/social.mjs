import { incidentCovers } from "./incident-covers.mjs";
import { markFor } from "../src/marks.js";
import { headline } from "../src/newsroom.js";
import fs from "node:fs";
import { createHash } from "node:crypto";
import { createCanvas, GlobalFonts, loadImage } from "@napi-rs/canvas";
import woff from "wawoff2";
import { format } from "../src/model.js";
import { pagesMeta, organisationSlug } from "../src/pages.js";

// Use only checked-in, reviewed marks. No network lookups at build time.
export async function buildSocial(dir, records, logos, hubs = []) {
  const font = await woff.decompress(
    fs.readFileSync(
      "node_modules/@fontsource-variable/public-sans/files/public-sans-latin-wght-normal.woff2",
    ),
  );
  if (!GlobalFonts.register(Buffer.from(font), "Public Sans"))
    throw Error("Missing social font");
  const icon = await loadImage(fs.readFileSync("src/favicon.svg"));
  const pngs = [];
  for (const size of [16, 32, 48, 180, 512]) {
    const c = createCanvas(size, size);
    c.getContext("2d").drawImage(icon, 0, 0, size, size);
    const bytes = c.toBuffer("image/png");
    fs.writeFileSync(
      dir +
        (size === 180
          ? "apple-touch-icon"
          : size === 512
            ? "social-icon"
            : "favicon-" + size) +
        ".png",
      bytes,
    );
    if (size <= 48) pngs.push({ size, bytes });
  }
  // PNG-backed ICO entries let browsers request their native resolution.
  const header = Buffer.alloc(6 + 16 * pngs.length);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngs.length, 4);
  let pos = header.length;
  pngs.forEach(({ size, bytes }, i) => {
    const j = 6 + i * 16;
    header[j] = header[j + 1] = size;
    header.writeUInt16LE(1, j + 4);
    header.writeUInt16LE(32, j + 6);
    header.writeUInt32LE(bytes.length, j + 8);
    header.writeUInt32LE(pos, j + 12);
    pos += bytes.length;
  });
  fs.writeFileSync(
    dir + "favicon.ico",
    Buffer.concat([header, ...pngs.map((p) => p.bytes)]),
  );
  fs.mkdirSync(dir + "social", { recursive: true });
  const images = new Map();
  const c = createCanvas(1200, 630),
    ctx = c.getContext("2d");
  const ink = "#102343",
    blue = "#214bc4";
  function text(value, x, y, size, color = ink, weight = 650, max = 1080) {
    ctx.fillStyle = color;
    ctx.font = weight + " " + size + 'px "Public Sans"';
    ctx.fillText(value, x, y, max);
  }
  function title(value, start, height) {
    for (let size = 76; size >= 32; size -= 2) {
      ctx.font = "700 " + size + 'px "Public Sans"';
      const lines = [];
      for (const word of value.split(/\s+/)) {
        let prev = lines.at(-1);
        if (prev && ctx.measureText(prev + " " + word).width <= 1080)
          lines[lines.length - 1] += " " + word;
        else lines.push(word);
      }
      const step = size * 1.14;
      if (lines.length * step > height) continue;
      lines.forEach((line, i) =>
        text(
          line,
          60,
          start + (height - lines.length * step) / 2 + size * 0.87 + i * step,
          size,
          ink,
          700,
        ),
      );
      return;
    }
    throw Error("Oversize social headline: " + value);
  }
  const cover = await incidentCovers(ctx, icon, logos);
  async function draw(key, heading, name, date, label) {
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, 1200, 630);
    ctx.drawImage(icon, 60, 44, 58, 58);
    text("SafeSG", 131, 90, 49, ink, 720);
    ctx.textAlign = "right";
    text(date, 1140, 84, 30, blue, 600, 710);
    ctx.textAlign = "left";
    ctx.fillStyle = ink;
    ctx.fillRect(60, 135, 1080, 3);
    if (name) {
      ctx.fillStyle = "#f1f5ff";
      ctx.fillRect(60, 170, 1080, 94);
      ctx.fillStyle = blue;
      ctx.fillRect(60, 170, 7, 94);
      const mark = markFor(logos, name, key.startsWith("SG-") ? key : undefined);
      if (mark) {
        const img = await loadImage(mark.icon);
        const ratio = Math.min(78 / img.width, 70 / img.height);
        if (mark.dark) {
          ctx.fillStyle = ink;
          ctx.fillRect(78, 175, 86, 84);
        }
        ctx.drawImage(
          img,
          121 - (img.width * ratio) / 2,
          217 - (img.height * ratio) / 2,
          img.width * ratio,
          img.height * ratio,
        );
      }
      text(name, mark ? 180 : 88, 230, 36, ink, 640, mark ? 935 : 1020);
    }
    title(heading, name ? 280 : 151, name ? 242 : 363);
    ctx.fillStyle = "#11294e";
    ctx.fillRect(0, 540, 1200, 90);
    text(label, 60, 596, 29, "#8ce0f1");
    ctx.textAlign = "right";
    text(
      key === "register"
        ? "Disclosures and PDPC decisions"
        : "Singapore data breaches",
      1140,
      596,
      29,
      "white",
    );
    ctx.textAlign = "left";
    await save(key);
  }
  async function save(key) {
    const bytes = await c.encode("png");
    const file =
      "social/" +
      key +
      "-" +
      createHash("sha256").update(bytes).digest("hex").slice(0, 12) +
      ".png";
    fs.writeFileSync(dir + file, bytes);
    images.set(key, file);
  }
  for (const [key, [heading]] of Object.entries(pagesMeta))
    await draw(
      key.replaceAll("/", "-"),
      key === "register" ? "Singapore data breaches" : heading,
      null,
      "breaches.01-digital.com",
      key === "quarterly" ? "Free newsletter" : key.startsWith("analysis") ? "Analysis" : "Public register",
    );
  for (const hub of hubs)
    await draw(hub.path.slice(1).replaceAll("/", "-"), hub.title, null, "breaches.01-digital.com", "Collections");
  for (const r of records) {
    const name = r.organisation;
    await cover(
      r,
      headline(r),
      r.disclosed
        ? "Disclosed " + format(r.disclosed)
        : "PDPC publication · " + format(r.regulatory.published),
    );
    await save(r.id);
    const slug = "org-" + organisationSlug(name);
    if (!images.has(slug))
      await draw(
        slug,
        "Incident history",
        name,
        "breaches.01-digital.com",
        "Organisation",
      );
  }
  const current = new Set(images.values());
  for (const old of fs.readdirSync(dir + "social"))
    if (old.endsWith(".png") && !current.has("social/" + old))
      fs.unlinkSync(dir + "social/" + old);
  return images;
}

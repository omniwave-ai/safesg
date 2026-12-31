import fs from "node:fs";
import assert from "node:assert/strict";
import { GlobalFonts, loadImage } from "@napi-rs/canvas";
import woff from "wawoff2";
import { mailSectors } from "../src/alerts-mail.js";
import { markFor } from "../src/marks.js";
import copy from "../src/social-headlines.json" with { type: "json" };

// Only the cover uses these short forms. The link title and record keep the original wording.
const aliases = new Map(
  Object.entries({
    "James Cook University Singapore": "JCU Singapore",
    "Immigration & Checkpoints Authority": "ICA",
    "Securities Investors Association (Singapore)": "SIAS",
    "Institute of Singapore Chartered Accountants": "ISCA",
    "Institution of Engineers, Singapore": "IES Singapore",
    "Information Technology Management Association Singapore": "ITMA Singapore",
    "North London Collegiate School Singapore": "NLCS Singapore",
    "Employment and Employability Institute": "e2i",
    "Singapore University of Social Sciences": "SUSS",
    "Consumers’ Association of Singapore": "CASE",
    "Henry Park Primary School Parents’ Association":
      "Henry Park Parents’ Association",
    "Keppel Telecommunications & Transportation": "Keppel T&T",
    "St. Joseph’s Institution International": "SJI International",
    "National University of Singapore": "NUS",
    "National University of Singapore Society": "NUSS",
    "SAFRA National Service Association": "SAFRA",
    "St Francis Methodist School (International)":
      "St Francis Methodist School",
    "Singapore Accountancy Commission": "SAC",
    "Kingsforce Management Services": "Kingsforce",
    "Protemps Employment Services": "Protemps",
    "Fire Safety Managers’ Association Singapore": "FSMA Singapore",
    "K Box Entertainment Group": "K Box",
    "Singapore Taekwondo Federation": "STF",
    "Coca-Cola Singapore Beverages": "Coca-Cola Singapore",
    "Habitat for Humanity Singapore": "Habitat Singapore",
    "Eagle Eye Security Management Services": "Eagle Eye Security",
  }),
);
// These square favicons contain substantial blank margins. Preserve the
// entire visible mark and give horizontal wordmarks a wider layout box.
const framing = new Map([
  // The website uses the square 32px icon. The cover uses the crest in SPF’s full masthead.
  ["Singapore Police Force", [0, 0, 275 / 775, 1]],
  ["ChampionTutor", [0.32, 0.32, 0.36, 0.36]],
  ["Endowus", [0.19, 0.19, 0.62, 0.62]],
  ["Asia Petworld", [0.06, 0.38, 0.9, 0.24]],
  ["Kumon Asia & Oceania", [0.03, 0.33, 0.94, 0.3]],
  ["Keppel Telecommunications & Transportation", [0, 0.3, 1, 0.4]],
  ["Protemps Employment Services", [0, 0.36, 1, 0.28]],
]);
const ink = "#102443",
  red = "#b32c1b";
function fit(ctx, value, width, limit, italic, max = 86) {
  const words = value.split(/\s+/);
  for (let size = max; size >= (italic ? 60 : 64); size -= 2) {
    const font =
      (italic ? "italic " : "") +
      size +
      (italic ? "px CoverItalic" : "px CoverRegular");
    ctx.font = font;
    ctx.letterSpacing = -(italic ? 0.035 : 0.04) * size + "px";
    // Balance lines without splitting a word or stranding a conjunction.
    const memo = new Map();
    function wrap(i, n) {
      if (i === words.length) return { lines: [], cost: 0 };
      if (!n) return;
      const key = i + ":" + n;
      if (memo.has(key)) return memo.get(key);
      let best;
      for (let j = i + 1; j <= words.length; j++) {
        const line = words.slice(i, j).join(" "),
          m = ctx.measureText(line);
        if (
          Math.max(m.width, m.actualBoundingBoxRight) +
            Math.max(m.actualBoundingBoxLeft, 0) >
          width
        )
          break;
        const rest = wrap(j, n - 1);
        if (!rest) continue;
        const cost =
          (width - m.width) ** 2 +
          rest.cost +
          (/ (and|to|the|of|at|in|for|a|&)$/i.test(line) ? width ** 2 : 0);
        if (!best || cost < best.cost)
          best = { lines: [line, ...rest.lines], cost };
      }
      memo.set(key, best);
      return best;
    }
    const out = wrap(0, limit);
    if (out)
      return {
        lines: out.lines,
        size,
        font,
        spacing: ctx.letterSpacing,
        height: out.lines.length * size * 1.06,
      };
  }
}
export async function incidentCovers(ctx, icon, logos) {
  for (const style of ["normal", "italic"]) {
    const font = fs.readFileSync(
      "node_modules/@fontsource/gelasio/files/gelasio-latin-400-" +
        style +
        ".woff2",
    );
    assert(
      GlobalFonts.register(
        Buffer.from(await woff.decompress(font)),
        style === "italic" ? "CoverItalic" : "CoverRegular",
      ),
    );
  }
  const plates = await Promise.all(
    mailSectors.map((_, i) =>
      loadImage(fs.readFileSync("src/design/plates/" + i + ".webp")),
    ),
  );
  return async function cover(r, heading, date) {
    const { organisation: name, id } = r,
      short = aliases.get(name) || name;
    const mark = markFor(logos, name, id);
    // https://www.police.gov.sg/images/spf/spf-images/home/singapore-police-force-crest.png?sfvrsn=a4fe0d94_1
    const artwork = name === "Singapore Police Force" && mark && !mark.incident
      ? fs.readFileSync("src/design/cover-marks/spf.png")
      : mark?.icon;
    const img = artwork && (await loadImage(artwork));
    const everlast = mark?.incident === "SG-5130" && mark.representation?.kind === "group";
    const [sx, sy, sw, sh] = everlast
      ? [0, 0, 80 / 668, 1]
      : (!mark?.incident && framing.get(name)) || [0, 0, 1, 1];
    const wide = img && (img.width * sw) / (img.height * sh) > 1.55;
    const w = wide ? 148 : 102;
    // Never reuse edited claims after a headline changes.
    const reviewed = copy[id]?.headline === heading;
    let title = reviewed ? copy[id].cover : heading;
    const a =
      fit(ctx, short, 646 - w - 18, 1, true) ||
      fit(ctx, short, 646 - w - 18, 2, true, 74);
    let b =
      fit(ctx, title, 646, 2, false) || fit(ctx, title, 646, 3, false, 70);
    if (!b && !reviewed) {
      title =
        r.status === "Reported" ? "Reported data breach" : "Data breach record";
      b = fit(ctx, title, 646, 2, false);
    }
    assert(a && b, id + " needs shorter copy: " + (!a ? short : title));
    const block = Math.max(102, a.height),
      gap = 24;
    assert(block + gap + b.height <= 410, id + " too tall");
    const y = 318 - (block + gap + b.height) / 2;
    ctx.save();
    ctx.fillStyle = "#faf8ef";
    ctx.fillRect(0, 0, 1200, 630);
    ctx.drawImage(icon, 60, 51, 46, 46);
    function label(value, x, base, size, weight) {
      ctx.font = weight + " " + size + 'px "Public Sans"';
      ctx.fillStyle = ink;
      ctx.letterSpacing = "-0.7px";
      ctx.fillText(value, x, base);
    }
    label("SafeSG", 117, 89, 41, 800);
    label(date, 60, 582, 32, 500);
    ctx.globalCompositeOperation = "multiply";
    const plate =
      id === "SG-3219"
        ? 8
        : id === "SG-5221"
          ? 3
          : mailSectors.indexOf(r.sector);
    ctx.drawImage(plates[plate], 745, 102, 428, 428);
    ctx.globalCompositeOperation = "source-over";
    const cy = y + block / 2;
    if (img) {
      const ratio =
        Math.min(w / (img.width * sw), 102 / (img.height * sh)) *
        (mark.dark ? 0.84 : 1);
      if (mark.dark) {
        ctx.fillStyle = ink;
        ctx.fillRect(60, cy - 51, w, 102);
      } else ctx.globalCompositeOperation = "multiply";
      // The lettering begins above the wider foot of the red emblem.
      ctx.save();
      if (everlast) {
        const left = 60 + (w - 80 * ratio) / 2;
        const top = cy - 57 * ratio;
        ctx.beginPath();
        ctx.rect(left, top, 64 * ratio, 114 * ratio);
        ctx.rect(left, top + 86 * ratio, 80 * ratio, 28 * ratio);
        ctx.clip();
      }
      ctx.drawImage(
        img,
        sx * img.width,
        sy * img.height,
        sw * img.width,
        sh * img.height,
        60 + (w - img.width * sw * ratio) / 2,
        cy - (img.height * sh * ratio) / 2,
        img.width * sw * ratio,
        img.height * sh * ratio,
      );
      ctx.restore();
      ctx.globalCompositeOperation = "source-over";
    } else {
      const letters = name
        .replace(/^The /i, "")
        .match(/[\p{L}\p{N}]+/gu)
        .slice(0, 2)
        .map((v) => v[0])
        .join("")
        .toUpperCase();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 3;
      ctx.strokeRect(62, cy - 49, 98, 98);
      ctx.textAlign = "center";
      label(letters, 111, cy + 15, 43, 700);
      ctx.textAlign = "left";
    }
    function paint(t, x, top, color) {
      ctx.fillStyle = color;
      ctx.font = t.font;
      ctx.letterSpacing = t.spacing;
      t.lines.forEach((s, i) =>
        ctx.fillText(s, x, top + t.size * (0.8 + 1.06 * i)),
      );
    }
    paint(a, 78 + w, y + (block - a.height) / 2, red);
    paint(b, 60, y + block + gap, ink);
    ctx.restore();
    return {
      id,
      short,
      title,
      nameSize: a.size,
      titleSize: b.size,
      logo: !!img,
      lines: [a.lines, b.lines],
      plate,
    };
  };
}

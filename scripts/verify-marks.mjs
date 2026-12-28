import assert from "node:assert/strict";
import { loadImage } from "@napi-rs/canvas";
import icons from "../src/brands.json" with { type: "json" };
import reviews from "../src/mark-reviews.json" with { type: "json" };

// Review identity and provenance editorially. Validate the actual local artwork offline.
export async function verifyMarks(
  records,
  library = icons,
  exceptions = reviews,
) {
  const names = new Set(records.map((r) => r.organisation));
  for (const { id, organisation: name } of records) {
    if (Object.hasOwn(library, name)) continue;
    const entry = Object.hasOwn(exceptions, name) && exceptions[name];
    assert(
      entry &&
        entry.incidents.includes(id) &&
        entry.reason.trim().length >= 15 &&
        /^\d{4}-\d{2}-\d{2}$/.test(entry.reviewed) &&
        Number.isFinite(Date.parse(entry.reviewed)),
      id + " needs logo review for " + name + ". Run node scripts/marks.mjs",
    );
  }
  for (const [name, entry] of Object.entries(exceptions)) {
    assert(
      !Object.hasOwn(library, name),
      "Remove completed mark review for " + name,
    );
    assert.deepEqual(
      [...entry.incidents].sort(),
      records
        .filter((r) => r.organisation === name)
        .map((r) => r.id)
        .sort(),
      "Stale logo review for " + name,
    );
  }
  for (const [name, mark] of Object.entries(library)) {
    assert(names.has(name), "Unmatched logo for " + name);
    for (const url of [mark.source, ...(mark.page ? [mark.page] : [])]) {
      const parsed = new URL(url);
      assert(
        parsed.protocol === "https:" && !parsed.username && !parsed.password,
        "Invalid logo source for " + name,
      );
    }
    const match =
      /^data:image\/(png|jpeg|webp|x-icon);base64,([a-zA-Z0-9+/]+=*)$/.exec(
        mark.icon,
      );
    assert(match, "Expected local logo for " + name);
    const bytes = Buffer.from(match[2], "base64");
    const sig = {
      png: "89504e470d0a1a0a",
      jpeg: "ffd8ff",
      webp: "52494646",
      "x-icon": "00000100",
    };
    assert(
      bytes.subarray(0, 8).toString("hex").startsWith(sig[match[1]]),
      "Incorrect logo format for " + name,
    );
    const img = await loadImage(bytes);
    assert(img.width && img.height, "Unreadable logo for " + name);
  }
  return {
    logos: Object.keys(library).length,
    initials: Object.keys(exceptions).length,
  };
}

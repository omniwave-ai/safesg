import { markFor } from "../src/marks.js";
import assert from "node:assert/strict";
import { loadImage } from "@napi-rs/canvas";
import icons from "../src/brands.json" with { type: "json" };
import reviews from "../src/mark-reviews.json" with { type: "json" };

export function needsMarkReview(entry, ids) {
  return !entry?.reviewed || ids.some((id) => !entry.incidents.includes(id));
}

// Retry one pending recent case per verified edition. Selection is stable
// across repeated release checks even after the pending entry is removed.
export function pendingMarkRetry(records, reviews, library, edition) {
  const day = Date.parse(edition.slice(0, 10));
  const eligible = records.filter(r => {
    const entry = reviews[r.organisation];
    if (!entry?.pending_since || entry.reviewed || library[r.organisation] ||
        entry.incidents.length !== 1 || entry.incidents[0] !== r.id) return false;
    const age = (day - Date.parse(r.occurred || r.disclosed?.slice(0, 10))) / 86400000;
    return age >= 0 && age <= 365;
  });
  if (!eligible.length) return;
  const slot = Math.floor(day / 86400000) + Number(edition.split(".")[1] || 0);
  return eligible[slot % eligible.length];
}

// Review identity and provenance editorially. Validate the actual local artwork offline.
export async function verifyMarks(
  records,
  library = icons,
  exceptions = reviews,
) {
  const names = new Set(records.map((r) => r.organisation));
  for (const { id, organisation: name } of records) {
    if (markFor(library, name, id)) continue;
    const entry = Object.hasOwn(exceptions, name) && exceptions[name];
    const date = entry?.reviewed ?? entry?.pending_since;
    assert(
      entry &&
        Object.hasOwn(entry, "reviewed") !==
          Object.hasOwn(entry, "pending_since") &&
        entry.incidents.includes(id) &&
        entry.reason.trim().length >= 15 &&
        /^\d{4}-\d{2}-\d{2}$/.test(date) &&
        Number.isFinite(Date.parse(date)),
      id + " needs logo review for " + name + ". Run node scripts/marks.mjs",
    );
  }
  for (const [name, entry] of Object.entries(exceptions)) {
    assert(
      !Object.hasOwn(library, name) || library[name].incident,
      "Remove completed mark review for " + name,
    );
    assert.deepEqual(
      [...entry.incidents].sort(),
      records
        .filter((r) => r.organisation === name && !markFor(library, name, r.id))
        .map((r) => r.id)
        .sort(),
      "Stale logo review for " + name,
    );
  }
  for (const [name, base] of Object.entries(library)) {
    const seen = new Set();
    for (const mark of [base, ...(base.variants ?? [])]) {
      if (mark.representation) {
        const { kind, name: label, basis } = mark.representation;
        const row = records.find(r => r.id === mark.incident && r.organisation === name);
        assert(
          row && typeof label === "string" && label.trim() &&
          typeof basis === "string" && basis.trim().length >= 20 &&
          (kind === "group" || (kind === "service" && row.related?.includes(label))),
          "Unverified group or service assignment for " + name,
        );
      }
      if (
        mark.incident ||
        mark.verifiedSite ||
        mark.pageImage !== undefined ||
        base.variants ||
        new URL(mark.source).hostname === "web.archive.org"
      ) {
        assert(
          records.some(
            (r) => r.id === mark.incident && r.organisation === name,
          ) && !seen.has(mark.incident),
          "Invalid logo assignment for " + name,
        );
        seen.add(mark.incident);
        assert(mark === base || !mark.variants, "Nested variants");
        assert(
          /^\d{4}-\d{2}-\d{2}$/.test(mark.reviewed) &&
            Number.isFinite(Date.parse(mark.reviewed)),
          "Missing logo verification date",
        );
        // A dated Wix page may preserve only a thumbnail URL. The original
        // must have exactly the same publisher account, media ID and format.
        const captures = [];
        if (mark.verifiedSite) {
          const page = new URL(mark.page),
            asset = new URL(mark.source);
          const domain = (url) => url.hostname.replace(/^www\./, "");
          const row = records.find((r) => r.id === mark.incident);
          const age =
            (Date.parse(mark.reviewed) -
              Date.parse(row.occurred || row.disclosed?.slice(0, 10))) /
            86400000;
          assert(
            mark.verifiedSite === true &&
              !mark.pageImage &&
              domain(page) === domain(asset) &&
              domain(page) !== "web.archive.org" &&
              asset.pathname.toLowerCase().endsWith(".png") &&
              age >= 0 &&
              age <= 365,
            "Invalid official site mark for " + name,
          );
        } else if (mark.pageImage !== undefined) {
          captures.push(mark.page);
          assert(
            /^https:\/\/static\.wixstatic\.com\/media\/[a-f0-9]{6}_[a-f0-9]{32}~mv2\.(jpg|png)$/.test(
              mark.source,
            ) &&
              typeof mark.pageImage === "string" &&
              mark.pageImage
                .replaceAll("%7E", "~")
                .startsWith(mark.source + "/v1/"),
            "Mismatched historical media reference for " + name,
          );
        } else {
          captures.push(mark.page, mark.source);
        }
        for (const url of captures) {
          assert(
            /^https:\/\/web\.archive\.org\/web\/\d{14}(?:id_)?\/https?:\/\/.+/.test(
              url,
            ),
            "Missing dated archive capture for " + name,
          );
        }
      }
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
  }
  return {
    logos: names.size - Object.keys(exceptions).length,
    initials: Object.keys(exceptions).length,
  };
}

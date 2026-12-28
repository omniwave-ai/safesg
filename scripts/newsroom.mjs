import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import copy from "../src/newsroom.json" with { type: "json" };
import { listingDate, shift } from "../src/model.js";
export function checkNewsroom(records, through, entries = copy) {
  const seen = new Set();
  for (const r of records) {
    const e = entries[r.id],
      message =
        r.id +
        " needs editorial review. Run npm run editorial and follow the printed prompt.";
    assert(
      e &&
        e.original === r.title &&
        e.revision ===
          createHash("sha256").update(JSON.stringify(r)).digest("hex"),
      message,
    );
    assert(
      e.headline.trim().length > 0 && !/[\r\n]/.test(e.headline) &&
        e.headline.length <= 115 &&
        !/[.!?]$|^Someone |\. [A-Z][a-z]+ /.test(
          e.headline.replaceAll("St. ", "St ").replaceAll("C. ", "C "),
        ),
      message + " " + e.headline,
    );
    assert(!seen.has(e.headline), message);
    seen.add(e.headline);
    assert.equal(!!e.uncertainty, r.status === "Reported", message);
    if (listingDate(r) >= shift(through, -27))
      assert(
        e.deck?.trim() && e.advice?.trim() && e.deck !== e.headline,
        message,
      );
    assert(
      r.sources.some((s) => s.url),
      message,
    );
  }
}

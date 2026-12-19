import credits from "../data/credits.json" with { type: "json" };
import { esc } from "./model.js";

// Only publish an approved public handle for a specific, sourced revision.
// The actual consent receipt belongs in the private contribution log.
export function creditLine(r, approved = credits) {
  const handles = new Set();
  for (const c of approved) {
    if (
      c.id !== r.id ||
      c.optIn !== true ||
      typeof c.handle !== "string" ||
      !/^[A-Za-z0-9][A-Za-z0-9_-]{0,38}$/.test(c.handle) ||
      !r.revisions?.some((v) => v.edition === c.edition)
    )
      continue;
    handles.add("@" + c.handle);
  }
  return handles.size
    ? `<p class="note">Thanks to ${[...handles].map(esc).join(", ")} for helping check this record.</p>`
    : "";
}

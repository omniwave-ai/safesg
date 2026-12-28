import fs from "node:fs";
import { createHash } from "node:crypto";
import { records, release } from "./load.mjs";
import { checkNewsroom } from "./newsroom.mjs";
import entries from "../src/newsroom.json" with { type: "json" };
const args = process.argv.slice(2);
if (args.includes("--check")) {
  checkNewsroom(records, release.through);
  console.log(
    records.length +
      " records passed copy validation. This checks structure and revisions only.",
  );
} else {
  console.log(
    fs.readFileSync(new URL("./editorial-prompt.md", import.meta.url), "utf8"),
  );
  const selected = records.filter(
    (r) =>
      args.includes(r.id) ||
      args.includes("--all") ||
      (!args.length && entries[r.id]?.revision !== hash(r)),
  );
  if (args.length && !selected.length)
    throw Error("Supply an incident ID, --check or --all");
  for (const r of selected)
    console.log(
      JSON.stringify({
        revision: hash(r),
        original: r.title,
        record: r,
        previous: entries[r.id] || null,
      }),
    );
  console.log(selected.length + " records selected for review.");
}
function hash(r) {
  return createHash("sha256").update(JSON.stringify(r)).digest("hex");
}

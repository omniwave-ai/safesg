import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

// Never reconstruct history from today's records. Index the validated archive
// per ID so a citation takes one small read, regardless of edition count.
export function indexEditions(editions, root = "dist") {
  const byId = new Map();
  for (const { version, path: folder } of editions) {
    const dir = path.join(root, folder);
    const bytes = fs.readFileSync(path.join(dir, "incidents.json"));
    const manifest = JSON.parse(
      fs.readFileSync(path.join(dir, "manifest.json")),
    );
    const { records, release } = JSON.parse(bytes);
    if (
      version !== release.version ||
      createHash("sha256").update(bytes).digest("hex") !==
        manifest.sha256["incidents.json"]
    )
      throw Error("Archive changed while indexing");
    for (const r of records) {
      if (!/^SG-\d{4,}$/.test(r.id)) throw Error("Invalid archive ID");
      if (!byId.has(r.id))
        byId.set(r.id, { editions: {}, variants: [], lookup: new Map() });
      const entry = byId.get(r.id),
        raw = JSON.stringify(r);
      if (!entry.lookup.has(raw)) {
        entry.lookup.set(raw, entry.variants.length);
        entry.variants.push(r);
      }
      entry.editions[version] = entry.lookup.get(raw);
    }
  }
  const target = path.join(root, "releases/by-id");
  fs.mkdirSync(target, { recursive: true });
  for (const [id, { editions, variants }] of byId)
    fs.writeFileSync(
      path.join(target, id + ".json"),
      JSON.stringify({ editions, variants }),
    );
  for (const name of fs.readdirSync(target)) {
    if (/^SG-\d+\.json$/.test(name) && !byId.has(name.slice(0, -5)))
      fs.unlinkSync(path.join(target, name));
  }
}

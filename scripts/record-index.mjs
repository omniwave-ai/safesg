import fs from "node:fs";
import { indexSupplement } from "./assessment-editions.mjs";
import path from "node:path";
import { createHash } from "node:crypto";

// Never reconstruct history from today's records. Index the validated archive
// per ID so a citation takes one small read, regardless of edition count.
export function indexEditions(editions, root = "dist", supplements) {
  const byId = new Map();
  const rated = new Set();
  for (const edition of editions) {
    const { version, path: folder } = edition;
    const dir = path.join(root, folder);
    const bytes = fs.readFileSync(path.join(dir, "incidents.json"));
    const original = fs.readFileSync(path.join(dir, "manifest.json"));
    const manifest = JSON.parse(original);
    const { records, release } = JSON.parse(bytes);
    if (
      version !== release.version ||
      createHash("sha256").update(bytes).digest("hex") !==
        manifest.sha256["incidents.json"]
    )
      throw Error("Archive changed while indexing");
    const assessment = indexSupplement(
      edition,
      original,
      records,
      root,
      supplements,
    );
    if (assessment) rated.add(version);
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
      // A score can change without a change to the event. Use independent
      // indices and keep each saved page to a single Worker asset request.
      if (assessment) {
        entry.assessments ??= {};
        entry.ratings ??= [];
        entry.ratingLookup ??= new Map();
        const { edition_compiled, ...rating } = assessment(r.id);
        const key = JSON.stringify(rating);
        if (!entry.ratingLookup.has(key)) {
          entry.ratingLookup.set(key, entry.ratings.length);
          entry.ratings.push(rating);
        }
        entry.assessments[version] = {
          edition_compiled,
          index: entry.ratingLookup.get(key),
        };
      }
    }
  }
  const target = path.join(root, "releases/by-id");
  fs.mkdirSync(target, { recursive: true });
  for (const [id, { editions, variants, assessments, ratings }] of byId)
    fs.writeFileSync(
      path.join(target, id + ".json"),
      JSON.stringify({ editions, variants, assessments, ratings }),
    );
  for (const name of fs.readdirSync(target)) {
    if (/^SG-\d+\.json$/.test(name) && !byId.has(name.slice(0, -5)))
      fs.unlinkSync(path.join(target, name));
  }
  // A new assessment can leave the incident itself unchanged. Compare only
  // consecutive editions that both have a supplement, using each ID's index.
  return editions.map((edition, i) => {
    const before = editions[i + 1]?.version;
    if (!rated.has(edition.version)) return edition;
    let assessmentChanges = null;
    if (rated.has(before)) {
      assessmentChanges = 0;
      for (const { assessments } of byId.values()) {
        const a = assessments?.[before],
          b = assessments?.[edition.version];
        if (a && b && a.index !== b.index) assessmentChanges++;
      }
    }
    return { ...edition, assessmentChanges };
  });
}

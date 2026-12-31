import { isDeepStrictEqual } from "node:util";
import assert from "node:assert/strict";
const core = [
  "organisation",
  "related",
  "sector",
  "title",
  "summary",
  "category",
  "status",
  "occurred",
  "discovered",
  "notified",
  "disclosed",
  "impact",
  "geography",
  "information",
  "regulatory",
  "figures",
  "assessment",
  "profile",
  "updates",
  "citations",
  "sources",
];
// This guard limits the release scope. It cannot establish the truth of a claim.
export function checkCorrections(previous, current, edition, files) {
  assert.equal(current.length, previous.length, "Incident count changed");
  checkRelease(previous, current, edition, files);
}

// An evidence review is private. Only the resulting citations and records ship.
export function checkVerifiedRelease(
  previous,
  current,
  edition,
  files,
  reviews = {},
  notices = {},
) {
  checkRelease(previous, current, edition, files, { reviews, notices });
}

const norm = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
function names(r) {
  return [
    r.organisation,
    ...r.related,
    ...(r.profile.facts.suppliers || []).map((s) => s.provider),
  ].map(norm);
}
const primary = new Set([
  "Organisation notice",
  "Authority statement",
  "Issuer filing",
  "Official finding",
]);
const filled = (s) => typeof s === "string" && s.trim().length > 0;

function checkAddition(row, current, review, notice) {
  const id = row.id;
  assert(
    row.status === "Confirmed" && row.disclosed && row.citations.disclosed,
    id + " requires confirmed exposure and a dated disclosure",
  );
  assert(
    notice?.sources?.length && notice.action,
    id + " needs reader guidance",
  );
  assert(
    filled(review?.singapore) && filled(review?.event),
    id + " document the Singapore link and event",
  );
  const cited = review.evidence.map(({ url, origin }) => {
    const source = row.sources.find((s) => s.url === url);
    assert(
      source?.published && filled(origin),
      id + " cite the dated original and its origin",
    );
    return { ...source, origin: norm(origin) };
  });
  const original = cited.filter((s) => s.role === "Original investigation");
  assert(
    cited.some((s) => primary.has(s.role)) ||
      original.some((a) =>
        original.some(
          (b) =>
            norm(a.publisher) !== norm(b.publisher) &&
            a.origin !== b.origin &&
            new URL(a.url).hostname !== new URL(b.url).hostname,
        ),
      ),
    id + " needs confirmation or two independent originals",
  );
  const parties = names(row);
  const links = new Set(row.sources.map((s) => s.url));
  for (const other of current) {
    if (other.id === id) continue;
    const aliases = names(other);
    const sameParty =
      parties.includes(norm(other.organisation)) ||
      aliases.includes(norm(row.organisation));
    if (
      !aliases.some((n) => parties.includes(n)) &&
      !other.sources.some((s) => links.has(s.url))
    )
      continue;
    assert(
      filled(review.compared?.[other.id]),
      id + " compare with " + other.id,
    );
    if (sameParty) {
      const dates = (r) =>
        [r.occurred, r.discovered]
          .filter(Boolean)
          .map((day) => day.slice(0, 10));
      const earlier = dates(other),
        added = dates(row);
      assert(
        earlier.length &&
          added.length &&
          !added.some((day) => earlier.includes(day)) &&
          !other.sources.some((s) => links.has(s.url)),
        id + " possible follow-up to " + other.id + " needs human review",
      );
    }
  }
}

function checkRelease(previous, current, edition, files, verified) {
  const before = new Map(previous.map((row) => [row.id, row]));
  const allowed = new Set([
    "data/release.json",
    "data/harm-scores.json",
    "data/editions/" + edition + ".json.gz",
    "data/assessment-editions/" + edition + ".json.gz",
    "test/verified-counts.test.mjs",
  ]);
  if (verified) {
    for (const file of [
      "data/notices.json",
      "data/advisories.json",
      "data/notice-requests.json",
      "data/incident-context.json",
      "data/publishers.json",
      "src/newsroom.json",
      "src/brands.json",
      "src/mark-reviews.json",
    ])
      allowed.add(file);
  }
  for (const row of current) {
    const old = before.get(row.id);
    allowed.add("data/incidents/" + row.id + ".json");
    if (!old && verified) {
      checkAddition(
        row,
        current,
        verified.reviews[row.id],
        verified.notices[row.id],
      );
      continue;
    }
    assert(
      old && row.uuid === old.uuid,
      row.id + " is not an existing incident",
    );
    assert.equal(
      row.organisation,
      old.organisation,
      row.id + " organisation changed",
    );
    assert(
      old.sources.every((s) => row.sources.some((t) => t.url === s.url)),
      row.id + " previous source removed",
    );
    before.delete(row.id);
  }
  for (const file of files)
    assert(allowed.has(file), "Unexpected release file " + file);
  assert(
    files.includes("data/release.json"),
    "Use a new edition for corrections",
  );
  const report = compare(previous, current, edition);
  assert(report.added + report.changed > 0 || (verified && files.includes("data/advisories.json")), "No material changes");
}

export function compare(previous, current, edition) {
  const live = new Map(current.map((row) => [row.id, row]));
  const report = { added: 0, changed: 0, unchanged: 0 };
  for (const old of previous) {
    const row = live.get(old.id);
    assert(
      row,
      old.id + " missing. Review withdrawals separately before removing an ID.",
    );
    assert.equal(row.uuid, old.uuid, old.id + " UUID changed");
    const history = old.revisions || [];
    const log = row.revisions || [];
    assert.deepEqual(
      log.slice(0, history.length),
      history,
      old.id + " existing history changed",
    );
    const notes = log.slice(history.length);
    const fields = core.filter((k) => !isDeepStrictEqual(old[k], row[k]));
    for (const k of fields) {
      // A citation or supporting link may accompany the same field correction.
      if (
        ["citations", "sources"].includes(k) &&
        fields.some((f) => !["citations", "sources"].includes(f))
      )
        continue;
      assert(
        notes.some((note) => note.field === k && note.edition === edition),
        old.id + " add a sourced revision for " + k,
      );
    }
    for (const note of notes)
      assert(
        fields.includes(note.field) && note.edition === edition,
        old.id + " unmatched revision",
      );
    if (fields.length) report.changed++;
    else report.unchanged++;
    live.delete(row.id);
  }
  report.added = live.size;
  return report;
}

// The same release can close research requests and revise the linked accounts.
// Reject unrelated edits even if the rest of the register is structurally valid.
export function checkResearchScope(touched, before, after, open, remaining) {
  const changed = new Map(touched.map((r) => [r.id, r]));
  for (const id of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (!changed.has(id))
      assert.deepEqual(after[id], before[id], "Unrelated account " + id);
  }
  assert.deepEqual(
    remaining,
    open.filter(
      (id) =>
        !changed
          .get(id)
          ?.sources.some((s) => s.role && s.role !== "Listing metadata"),
    ),
    "Only close requests with newly reviewed evidence",
  );
}

export function checkNewsroomScope(previous, current, touched) {
  for (const id of new Set([...Object.keys(previous), ...Object.keys(current)])) {
    assert(Object.hasOwn(current, id), "Removed reader copy " + id);
    if (!touched.some(r => r.id === id))
      assert.deepEqual(current[id], previous[id], "Unrelated reader copy " + id);
  }
}

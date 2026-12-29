// Transform an evidence packet into a narrowly scoped draft in an isolated checkout.
// No model-generated commands, filenames, links or publication permissions.
import fs from "node:fs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fingerprint } from "./harm-scores.mjs";
import { readerPacket } from "./reader-review.mjs";
import { gaps } from "../src/harm-label.js";
import { derive } from "../src/impact.js";

const read = (file) => JSON.parse(fs.readFileSync(file));
const write = (file, data) =>
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
const bundle = read(".local/evidence.json");
const { draft: d, day, sources: pair } = bundle;
const fresh = d.decision === "new";
assert(fresh || d.decision === "update");
const rel = read("data/release.json");
const base = execFileSync("git", ["rev-parse", "HEAD"], {
  encoding: "utf8",
}).trim();
const notes = read("data/incident-context.json"),
  notices = read("data/notices.json");
const sources = pair.map(({ url, publisher, published }, i) => ({
  publisher,
  url,
  published,
  role: "Original investigation",
  scope: d.evidence[i].scope,
}));
const [a, b] = sources.map((s) => s.url);
const file = (id) => {
  assert(/^SG-\d{4,}$/.test(id));
  return "data/incidents/" + id + ".json";
};
function prepare() {
  assert(
    day >= rel.compiled && day >= rel.through && /^\d{4}-\d\d-\d\d$/.test(day),
  );
  const version =
    day +
    "." +
    (rel.version.startsWith(day + ".")
      ? Number(rel.version.split(".")[1]) + 1
      : 1);
  const longDay = new Date(day).toLocaleDateString("en-GB", {
    timeZone: "UTC",
    dateStyle: "long",
  });
  const next = {
    ...rel,
    version,
    through: day,
    compiled: day,
    updates_through: day,
    coverage: rel.coverage.replace(
      /to \d{1,2} [A-Za-z]+ \d{4}/,
      "to " + longDay,
    ),
  };
  assert(next.coverage.includes(longDay));
  let r,
    id = d.existing;
  const additions = {};
  if (fresh) {
    let n = 1;
    do {
      id = "SG-" + String(n++).padStart(4, "0");
    } while (
      fs.existsSync(file(id)) ||
      fs.existsSync("data/merged/" + id + ".json")
    );
    assert(!Object.hasOwn(notes, id) && !Object.hasOwn(notices, id));
    const org = d.organisation;
    assert(
      /^[\p{L}\p{N}][\p{L}\p{N} .(),'’&+/-]{0,98}$/u.test(org) && !(org in {}),
    );
    r = {
      id,
      uuid: randomUUID(),
      organisation: org,
      related: d.supplier ? [d.supplier] : [],
      sector: d.sector,
      title: d.headline,
      summary: d.summary,
      status: "Confirmed",
      impact: null,
      category: d.copied === "yes" ? "Data theft" : "Unauthorised access",
      occurred: d.occurred || null,
      discovered: null,
      notified: d.notified || null,
      disclosed: d.date,
      regulatory: null,
      updates: [],
      information: d.information,
      sources,
      assessment: {
        actor: "Unknown",
        action: "Unknown",
        asset: "Unknown",
        attributes: ["Confidentiality"],
        source: a,
      },
      citations: { disclosed: a },
      geography: {
        source: a,
        basis: d.singapore,
        comparisons: [],
        scope: "Undisclosed",
        population_scope: "Undisclosed",
      },
    };
    for (const k of ["notified", "occurred"]) if (r[k]) r.citations[k] = a;
    const facts = {};
    if (d.copied === "yes") facts.distribution = "Copied or taken";
    if (d.supplier)
      facts.suppliers = [
        { provider: d.supplier, service: d.service, source: a },
      ];
    r.profile = derive(r, facts);
    notices[id] = {
      reviewed: day,
      stage: r.notified ? "Direct notice" : "Public statement",
      who: d.who,
      what: d.what,
      action: d.advice,
      help: null,
      sources: [a, b],
    };
    write("data/notices.json", notices);
    const marks = read("src/mark-reviews.json");
    assert(
      !Object.hasOwn(marks, org) &&
        !Object.hasOwn(read("src/brands.json"), org),
    );
    marks[org] = {
      reviewed: day,
      incidents: [id],
      reason:
        "The cited reports do not establish a verified official icon. Use initials pending a separate brand check.",
    };
    write("src/mark-reviews.json", marks);
    additions[id] = {
      singapore: d.singapore,
      event: d.event,
      compared: {},
      evidence: sources.map(({ url }, i) => ({
        url,
        origin: d.evidence[i].origin,
      })),
    };
  } else {
    r = read(file(id));
    assert(
      r.id === id &&
        d.date > r.disclosed?.slice(0, 10) &&
        r.updates.every((u) => u.date < d.date),
    );
    r.sources.push(...sources);
    r.updates.push({
      date: d.date,
      text: d.summary,
      source: a,
      reporting: [b],
    });
    (r.revisions ??= []).push({
      field: "updates",
      edition: version,
      reason:
        "Further reporting established a development in the same incident.",
      source: a,
    });
  }
  const facts = notes[id]?.facts || [];
  const headings = facts.some((f) => f.heading);
  facts.push(
    {
      kind: "finding",
      ...(headings ? { heading: d.headline } : {}),
      text: d.context,
      url: a,
      locator: d.locator,
    },
    { kind: "response", text: d.response, url: b, locator: d.response_locator },
  );
  notes[id] = { revision: fingerprint(r), uuid: r.uuid, facts };
  write("data/incident-context.json", notes);
  write(file(id), r);
  write("data/release.json", next);
  write(".local/verified-release.json", { base, edition: version, additions });
  write(".local/rapid-target.json", { id, version, before: rel.version, base });
}
function copy() {
  const { id } = read(".local/rapid-target.json");
  const r = read(file(id)),
    p = readerPacket(r);
  const newsroom = read("src/newsroom.json");
  const e = fresh
    ? {
        headline: d.headline,
        original: r.title,
        deck: d.deck,
        advice: d.advice,
        lead: d.summary,
        reader: {
          leadRefs: [1, 2],
          sections: [
            { heading: "What happened", text: d.context, refs: [1] },
            {
              heading: "How the organisation responded",
              text: d.response,
              refs: [2],
            },
          ],
          groups: {},
        },
      }
    : newsroom[id];
  if (!fresh) {
    const prior = JSON.parse(
      execFileSync("git", ["show", "HEAD:data/harm-scores.json"], {
        encoding: "utf8",
        maxBuffer: 8 * 1024 * 1024,
      }),
    ).records[id];
    const current = read("data/harm-scores.json").records[id];
    const outcomes = (entry) => entry.groups.map((g) => [g.score, g.gap]);
    assert.deepEqual(
      outcomes(current),
      outcomes(prior),
      "Material change in harm requires full review",
    );
    (e.developments ??= {})[d.date] = {
      title: d.headline,
      kind: "Update",
      body: d.summary,
    };
    e.reader.sections.push({
      heading: d.headline,
      text: d.context + " " + d.response,
      refs: [r.sources.length - 1, r.sources.length],
    });
  }
  assert(p.evidence && p.groups.length);
  const groups = Object.fromEntries(
    p.groups.map((g) => {
      const old = e.reader.groups[g.group];
      if (old && (g.band ? old.why : old.missing)) return [g.group, old];
      assert((fresh || !g.band) && g.group.length <= 90);
      return [
        g.group,
        {
          label: g.group,
          ...(g.band
            ? { why: d.what }
            : {
                missing: gaps[g.gap],
              }),
        },
      ];
    }),
  );
  e.reader.groups = groups;
  e.reader.evidence = p.evidence;
  e.revision = fingerprint(r);
  newsroom[id] = e;
  write("src/newsroom.json", newsroom);
  write(".local/candidate.json", {
    record: r,
    story: e,
    notes: notes[id],
    notice: notices[id],
  });
}
function checks() {
  const { id, version } = read(".local/rapid-target.json");
  const ledger = read("data/source-checks.json");
  assert(fs.existsSync("data/editions/" + version + ".json.gz"));
  for (const url of [a, b]) ledger.push({ id, url, checked: day });
  write("data/source-checks.json", ledger);
}
const action = process.argv[2];
assert(["prepare", "copy", "checks"].includes(action));
({ prepare, copy, checks })[action]();

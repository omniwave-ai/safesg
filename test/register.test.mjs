import test from "node:test";
import assert from "node:assert/strict";
import { select, buckets, dayOf, monday, csv } from "../src/model.js";
import { records, release, validate, archive } from "../scripts/load.mjs";
const list = (mode, period = 0, extra = {}) =>
  select(records, release.through, { mode, period, ...extra });
test("One incident per ID, one source URL per decision, no double penalty", () => {
  const pd = list("pdpc"),
    news = list("news");
  assert.equal(new Set(records.map((r) => r.id)).size, records.length);
  assert.equal(new Set([...news, ...pd]).size, records.length);
  const pair = pd.filter((r) => r.organisation === "Singapore Data Hub");
  assert.equal(pair.length, 2);
  assert.equal(new Set(pair.map((r) => r.regulatory.publication_url)).size, 1);
  assert.equal(
    pair.reduce((n, r) => n + r.regulatory.penalty_sgd, 0),
    17500,
  );
  const old = records.find((r) => r.id === "SG-0031");
  assert.equal(dayOf(old, "news"), "2025-08-01");
  assert.equal(dayOf(old, "pdpc"), "2026-02-26");
  assert(news.every((r) => r.disclosed && r.citations.disclosed));
  for (const row of pd.filter((r) => !r.disclosed)) assert(!news.includes(row));
});
test("A company statement can coincide with a decision without duplicating a listing", () => {
  const courts = list("news").find((r) => r.id === "SG-0032");
  assert.equal(courts.occurred, "2022-09-26");
  assert.equal(courts.disclosed, "2026-10-26");
  assert.equal(courts.regulatory.published, courts.disclosed);
  assert.notEqual(
    courts.citations.disclosed,
    courts.regulatory.publication_url,
  );
  assert.equal(courts.profile.exposure, "Loss of access");
  assert.equal(list("listed").filter((r) => r.id === courts.id).length, 1);
});
test("December reports distinguish the two brands from earlier incidents", () => {
  const record = records.find((r) => r.id === "SG-0046");
  assert.equal(record.profile.exposure, "Copied or taken");
  assert.equal(record.profile.scale.people, 80000);
  assert.equal(record.profile.scale.qualifier, "about");
  assert.equal(record.geography.population_scope, "Unknown");
  assert.equal(record.sources.length >= 2, true);
  assert.equal(
    records.find((r) => r.id === "SG-0045").profile.scale.people,
    null,
  );
  assert.equal(records.filter((r) => r.id === "SG-3185").length, 1);
});
test("14 December edition reconciles", () => {
  if (release.version !== "2026-12-14.15") return;
  assert.equal(records.length, 402);
  assert.deepEqual(
    [7, 28, 90, 365, 0].map((d) => list("news", d).length),
    [6, 11, 24, 30, 116],
  );
  assert.equal(list("pdpc").length, 348);
  assert.equal(
    new Set(list("pdpc").map((r) => r.regulatory.publication_url)).size,
    342,
  );
  assert.equal(list("news", 1)[0].organisation, "Parking.sg");
  assert.equal(list("news", 28, { status: "Reported" }).length, 2);
  assert.equal(list("news", 0, { q: "mycarforum" }).length, 1);
  assert.equal(list("news", 0, { q: "amadeus" })[0].impact.unit, "bookings");
  assert.equal(list("news", 0, { q: "Atlas Kitchen" })[0].impact.value, 340000);
});
test("Calendar days and weeks use Singapore boundaries", () => {
  assert.equal(monday("2026-12-13"), "2026-12-07");
  assert.equal(monday("2026-12-14"), "2026-12-14");
  const sample = [
    "2026-12-13T23:59:59+08:00",
    "2026-12-14",
    "2026-12-14T23:59:59+08:00",
    "2026-12-15",
  ].map((d, i) => ({ ...records[0], id: "" + i, disclosed: d }));
  assert.deepEqual(
    select(sample, "2026-12-14", { mode: "news", period: 1 }).map((r) => r.id),
    ["2", "1"],
  );
});
test("Every chart selection returns the same timeline IDs", () => {
  for (const mode of ["listed", "pdpc", "news", "occurred"])
    for (const period of [7, 28, 90, 365, 0]) {
      const r = list(mode, period);
      const bars = buckets(r, release.through, mode, period);
      assert.equal(
        bars.reduce((sum, x) => sum + x.n, 0),
        r.length,
      );
      for (const b of bars)
        assert.equal(b.n, list(mode, period, { bin: [b.from, b.to] }).length);
    }
});
test("Guardrails catch invalid dates, links, quantities and duplicate records", () => {
  const first = records[0];
  for (const patch of [
    { disclosed: "2026-02-31" },
    { disclosed: "2099-01-01" },
    { sources: [] },
    {
      sources: [
        { ...first.sources[0], url: "https://radar.honkwatch.com/country/sg" },
      ],
    },
    {
      sources: [
        { ...first.sources[0], url: "https://unreviewed.example/breach-list" },
      ],
    },
    { impact: { value: -1, unit: "people", qualifier: "exact" } },
    { title: "<b>x</b>" },
    { sources: [{ ...first.sources[0], url: "javascript:alert(0)" }] },
  ]) {
    assert.throws(() => validate([{ ...first, ...patch }]));
  }
  assert.throws(() => validate([first, first]));
  assert(csv([{ ...first, organisation: "=X" }]).includes("'=X"));
});

test("Historical coverage and publication-only decisions", () => {
  const news = list("news"),
    pdpc = list("pdpc");
  assert.equal(new Set(archive.map((x) => x.url)).size, archive.length);
  if (release.version === "2026-12-14.15") assert.equal(archive.length, 388);
  if (release.version === "2026-12-14.15")
    assert.equal(news.at(-1).disclosed, "2013-12-05");
  if (release.version === "2026-12-14.15")
    assert.equal(news.filter((r) => r.regulatory).length, 62);
  const yearly = buckets(news, release.through, "news", 0);
  if (release.version === "2026-12-14.15") assert.equal(yearly.length, 14);
  assert(yearly.every((b) => b.from.slice(0, 4) === b.to.slice(0, 4)));
  if (release.version === "2026-12-14.15")
    assert.equal(list("news", 0, { q: "Fullerton Health" }).length, 2);
  if (release.version === "2026-12-14.15")
    assert(!news.some((r) => r.id === "SG-2016"));
  assert(pdpc.some((r) => r.id === "SG-2016"));
  assert(archive.some((e) => e.type === "No breach found by PDPC"));
  for (const x of archive.filter((e) => e.type === "No breach found by PDPC")) {
    for (const r of pdpc.filter(
      (r) => r.regulatory.publication_url === x.url,
    )) {
      assert.equal(r.regulatory.outcome, "No PDPA breach found");
      assert.equal(r.regulatory.penalty_sgd, null);
    }
  }
});

test("A decision can cover multiple events and outcomes stay filterable", () => {
  const linked = list("pdpc");
  const cleared = linked.filter(
    (r) => r.regulatory.outcome === "No PDPA breach found",
  );
  assert(cleared.some((r) => r.status === "Confirmed"));
  assert(cleared.some((r) => r.status === "Reported"));
  const names = [
    "Cigna Europe",
    "Carousell",
    "Inmagine Lab",
    "Larsen & Toubro Infotech",
  ];
  for (const name of names) {
    const events = linked.filter((r) => r.organisation === name);
    const rows = events.filter((r) =>
      events.some(
        (other) =>
          other.id !== r.id &&
          other.regulatory.publication_url === r.regulatory.publication_url,
      ),
    );
    assert.equal(rows.length, 2);
    assert.equal(
      new Set(rows.map((r) => r.regulatory.publication_url)).size,
      1,
    );
    assert.notEqual(rows[0].title, rows[1].title);
  }
  const counts = [
    "Voluntary undertaking",
    "Financial penalty",
    "Warning",
    "Directions",
    "No PDPA breach found",
  ].map((status) => list("pdpc", 0, { status }).length);
  assert.equal(
    counts.reduce((a, b) => a + b),
    linked.length,
  );
  if (release.version === "2026-12-14.15")
    assert.deepEqual(counts, [117, 150, 50, 31]);
});

test("Source roles, risk labels and evidence references stay auditable", () => {
  const row = records.find((r) => r.id === "SG-5144");
  assert.deepEqual(row.assessment.attributes, ["Availability"]);
  for (const patch of [
    { source: "https://example.invalid/" },
    { attributes: ["Unknown", "Integrity"] },
    { attributes: ["Possession", "Confidentiality"] },
    { actor: "guessed" },
  ]) {
    assert.throws(() =>
      validate([{ ...row, assessment: { ...row.assessment, ...patch } }]),
    );
  }
  const scoped = records.find((r) => r.id === "SG-0011");
  assert(scoped.sources.some((s) => s.role === "Organisation notice"));
  assert.throws(() =>
    validate([
      { ...scoped, sources: scoped.sources.map(({ scope, ...s }) => s) },
    ]),
  );
  const copy = records.find((r) => r.id === "SG-5132");
  assert.equal(copy.sources.filter((s) => s.publisher === "PDPC").length, 2);
  assert.equal(copy.regulatory.penalty_sgd, 74000);
  assert.equal(records.filter((r) => r.organisation === "PPLingo").length, 1);
  assert.equal(records.find((r) => r.id === "SG-2006").disclosed, "2017-11-30");
  assert.equal(records.find((r) => r.id === "SG-2015").disclosed, "2020-09-10");
  for (const id of ["SG-0018", "SG-0021", "SG-0030"]) {
    const r = records.find((x) => x.id === id);
    assert(r.discovered);
    assert.equal(r.occurred, null);
  }
  if (release.version === "2026-12-14.15") {
    assert.equal(records.filter((r) => r.assessment).length, 402);
    assert.equal(
      new Set(records.flatMap((r) => r.sources.map((s) => s.url))).size,
      613,
    );
    assert.equal(
      new Set(
        records.flatMap((r) =>
          r.sources.filter((s) => s.publisher === "PDPC").map((s) => s.url),
        ),
      ).size,
      345,
    );
  }
});

test("Check documented access, loss of availability and exposure risk individually", () => {
  const lookup = (id) => records.find((r) => r.id === id);
  assert.deepEqual(lookup("SG-5166").assessment.attributes, [
    "Confidentiality",
    "Availability",
  ]);
  assert.deepEqual(lookup("SG-5294").assessment.attributes, [
    "Confidentiality",
  ]);
  assert.deepEqual(lookup("SG-5214").assessment.attributes, ["Possession"]);
  assert.equal(lookup("SG-5144").regulatory.notified_pdpc, "2020-09-04");
  assert(lookup("SG-5144").information.includes("Orders and bookings"));
  assert(
    lookup("SG-0004").sources.some((s) => s.role === "Organisation notice"),
  );
  assert.equal(lookup("SG-5201").assessment.actor, "Unknown");
});

test("A later regulatory decision can refer to an existing incident without creating another", async () => {
  const { merges, mergedRecords } = await import("../scripts/load.mjs");
  const link = merges.find((m) => m.id === "SG-5510");
  assert.equal(link.into, "SG-0038");
  const prior = mergedRecords.find((r) => r.id === link.id);
  assert.equal(link.uuid, prior.uuid);
  assert(!records.some((r) => r.id === link.id));
  const live = records.find((r) => r.id === link.into);
  assert.equal(live.occurred, prior.occurred);
  assert.equal(live.profile.scale.people, 2);
  assert(
    live.updates.some((x) => x.source === prior.regulatory.publication_url),
  );
  assert.equal(list("pdpc", 0, { q: "Riverfront Residences" }).length, 1);
});

test("365 days clip both calendar edges and include leap day", () => {
  const bars = buckets([], "2024-07-09", "news", 365);
  assert.equal(bars[0].from, "2023-07-11");
  assert.equal(bars[0].to, "2023-07-31");
  assert.equal(bars[7].to, "2024-02-29");
  assert.equal(bars.at(-1).to, "2024-07-09");
});

test("16 December research edition counts regulatory notices separately from disclosures", () => {
  if (release.version !== "2026-12-16.4") return;
  assert.deepEqual(
    ["listed", "news", "occurred", "pdpc"].map((mode) => list(mode).length),
    [405, 123, 50, 348],
  );
  assert.equal(records.filter((r) => r.discovered).length, 49);
  assert.equal(records.filter((r) => r.regulatory?.notified_pdpc).length, 114);
  assert.equal(records.filter((r) => r.notified).length, 16);
  const in2024 = { bin: ["2024-01-01", "2024-12-31"] };
  assert.equal(list("listed", 0, in2024).length, 57);
  assert.equal(list("news", 0, in2024).length, 12);
  const changes = records.flatMap(
    (r) => r.revisions?.filter((x) => x.edition === release.version) || [],
  );
  assert.equal(changes.length, 24);
  assert(
    changes.every((x) =>
      ["occurred", "discovered", "regulatory"].includes(x.field),
    ),
  );
  const portal = records.find((r) => r.id === "SG-3276");
  assert.deepEqual(
    [
      portal.occurred,
      portal.discovered,
      portal.regulatory.notified_pdpc,
      portal.disclosed,
    ],
    ["2020-04-16", "2020-09-08", "2020-10-26", null],
  );
});

test("The Academy follow-up keeps disclosure, detection and regulatory dates separate", () => {
  const r = records.find((r) => r.id === "SG-5166");
  assert.equal(r.discovered, "2023-07-13");
  assert.equal(r.regulatory.notified_pdpc, "2023-08-04");
  assert(
    r.updates.some(
      (u) =>
        u.date === "2023-11-06" &&
        u.source.startsWith("https://www.moh.gov.sg/"),
    ),
  );
  if (release.version === "2026-12-16.5") {
    assert.equal(dayOf(r, "listed"), "2023-09-11");
    assert.equal(r.occurred, null);
    assert.deepEqual(
      ["listed", "news", "occurred", "pdpc"].map((m) => list(m).length),
      [405, 123, 50, 348],
    );
    assert.equal(records.filter((x) => x.discovered).length, 50);
    assert.equal(
      records.filter((x) => x.regulatory?.notified_pdpc).length,
      115,
    );
    assert.equal(records.filter((x) => x.notified).length, 16);
    assert.equal(
      new Set(records.flatMap((x) => x.sources.map((s) => s.url))).size,
      629,
    );
  }
});

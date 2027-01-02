import test from "node:test";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import assert from "node:assert/strict";
import { unpack } from "../scripts/editions.mjs";
import { claims } from "../src/claims.js";
import { footprint } from "../src/geography.js";
import { derive } from "../src/impact.js";
import { profileDetail } from "../src/impact-view.js";

function edition(number) {
  const { files } = unpack("data/editions/2026-12-16." + number + ".json.gz");
  return new Map(
    JSON.parse(files["incidents.json"]).records.map((r) => [r.id, r]),
  );
}

test("Evidence dates keep detection, notices and public reporting separate", () => {
  const before = edition(7),
    after = edition(8);
  const changed = [];
  for (const [id, r] of after) {
    const dates = (item) =>
      new Map(
        claims(item)
          .filter(({ key }) =>
            [
              "occurred",
              "discovered",
              "notified",
              "notified_pdpc",
              "disclosed",
            ].includes(key),
          )
          .map(({ key, value }) => [key, value]),
      );
    const old = dates(before.get(id));
    for (const [key, value] of dates(r)) {
      if (old.get(key) !== value) changed.push([key, id, value]);
      old.delete(key);
    }
    assert.equal(old.size, 0);
  }
  assert.equal(changed.length, 25);
  assert.deepEqual(changed.filter(([key]) => key === "disclosed").sort(), [
    ["disclosed", "SG-3375", "2021-10-21"],
    ["disclosed", "SG-4339", "2021-01-20"],
    ["disclosed", "SG-5156", "2019-03-11"],
  ]);
  assert.equal(after.get("SG-4339").discovered, null);
  assert.equal(after.get("SG-3339").disclosed, null);
  assert.equal(after.get("SG-3106").notified, "2014-10-02");
  assert.equal(after.get("SG-3093").notified, null);
});

test("The eight corrected populations retain bounds, overlaps and distinct units", () => {
  const after = edition(8);
  const get = (id) => after.get("SG-" + id);
  const counts = (id) => get(id).figures.map((f) => f.value);
  for (const [id, n] of [
    ["5163", null],
    ["5227", null],
    ["3089", null],
    ["3136", null],
    ["3096", 2],
    ["3127", 2472],
    ["3126", 8022],
    ["3232", 134],
  ]) {
    const r = get(id);
    assert.equal(derive(r, r.profile.facts).scale.people, n);
    assert.notEqual(footprint(r).population_scope, "Singapore-specific");
  }
  assert.equal(
    get("5163").impact.value - counts("5163").reduce((a, b) => a + b),
    9000,
  );
  assert.match(get("5163").summary, /9,000/);
  assert.deepEqual(counts("5227"), [206240, 44688]);
  assert.match(
    profileDetail(get("5227"), () => ""),
    /over 250,000 people/,
  );
  assert.equal(get("3089").impact.unit, "customers at risk");
  assert.deepEqual(counts("3136"), [11384, 10074, 1200]);
  assert.deepEqual(counts("3096"), [4000]);
  assert.equal(get("3096").figures[0].unit, "people at risk");
  assert.deepEqual(counts("3127"), [2223, 3764]);
  assert.deepEqual(counts("3126"), [7794]);
  assert.deepEqual(counts("3232"), [129, 5]);
});

test("Chicha moved to the issuer announcement, separate from 30 supporting dates", () => {
  const before = edition(8),
    after = edition(9);
  assert.equal(after.size, 405);
  assert.equal(before.size, after.size);
  const totals = {};
  let changed = 0;
  for (const [id, r] of after) {
    const old = before.get(id);
    assert.equal(old.uuid, r.uuid);
    if (JSON.stringify(old) !== JSON.stringify(r)) changed++;
    for (const key of [
      "occurred",
      "discovered",
      "notified",
      "notified_pdpc",
      "disclosed",
    ]) {
      const get = (item) =>
        key === "notified_pdpc" ? item.regulatory?.notified_pdpc : item[key];
      if (get(old) === get(r)) continue;
      assert.ok(get(r));
      totals[key] = (totals[key] ?? 0) + 1;
    }
  }
  assert.equal(changed, 27);
  assert.deepEqual(totals, {
    occurred: 6,
    discovered: 11,
    notified: 4,
    notified_pdpc: 9,
    disclosed: 1,
  });
  const tea = after.get("SG-2029");
  assert.equal(tea.disclosed, "2024-06-19T18:02:05+08:00");
  assert.equal(tea.occurred, "2024-04-29");
  assert.equal(tea.discovered, "2024-06-11");
  assert.equal(tea.notified, "2024-06-23");
  assert.equal(new URL(tea.citations.disclosed).hostname, "links.sgx.com");
  assert.equal(after.get("SG-0032").notified, null);
  assert.equal(after.get("SG-0032").regulatory.notified_pdpc, "2023-01-13");
});

test("Individual data items, addresses, personnel and platform totals retain their units", () => {
  const rows = edition(9);
  for (const [id, value, unit, people] of [
    ["SG-0024", 467, "email addresses", null],
    ["SG-2029", 247185, "pieces of personal data", null],
    ["SG-2004", 854, "people", 854],
  ]) {
    const r = rows.get(id);
    assert.equal(r.impact.value, value);
    assert.equal(r.impact.unit, unit);
    assert.equal(derive(r, r.profile.facts).scale.people, people);
  }
  const platform = rows.get("SG-5132");
  assert.equal(platform.impact.scope, "Global");
  assert.deepEqual(
    platform.figures.map((f) => f.value),
    [303238, 244021, 9395, 490],
  );
  assert.equal(
    platform.figures.reduce((s, f) => s + f.value, 0),
    platform.impact.value,
  );
});

test("The Widex and CH Offshore notices establish public dates without moving regulator outcomes", () => {
  const before = edition(9),
    after = edition(10);
  const moved = [];
  let changes = 0;
  assert.equal(after.size, 405);
  for (const [id, r] of after) {
    const prev = before.get(id);
    assert.equal(r.uuid, prev.uuid);
    assert.deepEqual(r.regulatory, prev.regulatory);
    assert.deepEqual(r.impact, prev.impact);
    if (JSON.stringify(prev) !== JSON.stringify(r)) changes++;
    if (r.disclosed !== prev.disclosed) {
      assert.equal(prev.disclosed, null);
      assert.ok(r.disclosed.slice(0, 10) < r.regulatory.published);
      assert.notEqual(r.citations.disclosed, r.citations.impact);
      moved.push(id);
    }
  }
  assert.equal(changes, 22);
  assert.deepEqual(moved.sort(), ["SG-3408", "SG-5183"]);
  const widex = after.get("SG-3408");
  assert.equal(widex.disclosed, "2024-09-10");
  assert.equal(widex.discovered, "2024-07-05");
  assert.equal(widex.notified, null);
  assert.equal(widex.impact.value, 10281);
  assert.ok(widex.information.includes("Health context"));
  assert.equal(widex.profile.severity, "Very high");
  const offshore = after.get("SG-5183");
  assert.equal(offshore.disclosed, "2024-05-13T17:41:59+08:00");
  assert.equal(offshore.impact.value, 5906);
  assert.equal(after.get("SG-5274").notified, "2021-02-04");
  assert.equal(after.get("SG-3275").notified, "2020-07-24");
  assert.equal(after.get("SG-3275").disclosed, null);
  const club = after.get("SG-3165");
  assert.match(club.summary, /467 people/);
  assert.equal(club.impact.value, 155 + 284 + 28);
  assert.doesNotMatch(after.get("SG-5271").summary, /467 people/);
});

test("Supporting dates and newly documented populations leave every public listing unchanged", () => {
  const before = edition(10),
    after = edition(11);
  const dates = { occurred: 0, discovered: 0, notified_pdpc: 0 };
  let changed = 0;
  const populations = {};
  assert.equal(after.size, before.size);
  for (const [id, r] of after) {
    const prev = before.get(id);
    assert.equal(r.uuid, prev.uuid);
    assert.equal(r.disclosed, prev.disclosed);
    assert.equal(r.regulatory?.published, prev.regulatory?.published);
    assert.equal(r.notified, prev.notified);
    if (JSON.stringify(prev) !== JSON.stringify(r)) changed++;
    for (const field of Object.keys(dates)) {
      const value = (row) =>
        field === "notified_pdpc" ? row.regulatory?.notified_pdpc : row[field];
      if (value(prev) === value(r)) continue;
      assert.equal(value(prev), null);
      dates[field]++;
    }
    if (JSON.stringify(prev.impact) !== JSON.stringify(r.impact)) {
      assert.equal(prev.impact, null);
      assert.equal(r.impact.scope, "Unknown");
      assert.equal(r.impact.unit, "people");
      populations[id] = r.impact.value;
    }
  }
  assert.equal(changed, 23);
  assert.deepEqual(dates, { occurred: 9, discovered: 7, notified_pdpc: 1 });
  assert.deepEqual(populations, {
    "SG-3100": 2,
    "SG-3172": 9,
    "SG-3253": 8,
    "SG-5142": 2,
  });
  assert.equal(after.get("SG-5142").profile.severity, "High");
  assert.equal(after.get("SG-3280").occurred, "2020-02-14");
  assert.equal(after.get("SG-3332").occurred, "2022-09-05");
  assert.equal(
    after.get("SG-3332").citations.occurred,
    after.get("SG-5221").regulatory.publication_url,
  );
  assert.equal(after.get("SG-5272").regulatory.notified_pdpc, "2020-07-27");
  assert.equal(after.get("SG-5201").notified, null);
  assert.equal(after.get("SG-3351").notified, null);
});

test("Company responses clarify Commonwealth and Kingsforce without inflating counts", () => {
  const before = edition(11),
    after = edition(12);
  const moved = [],
    ratings = {};
  let changed = 0;
  assert.equal(after.size, before.size);
  for (const [id, r] of after) {
    const old = before.get(id);
    assert.equal(r.uuid, old.uuid);
    assert.deepEqual(r.regulatory, old.regulatory);
    assert.deepEqual(r.impact, old.impact);
    assert.deepEqual(r.figures, old.figures);
    if (JSON.stringify(old) !== JSON.stringify(r)) changed++;
    if (r.disclosed !== old.disclosed) moved.push(id);
    if (r.profile.severity !== old.profile.severity)
      ratings[id] = r.profile.severity;
  }
  assert.equal(changed, 11);
  assert.deepEqual(moved, ["SG-3318"]);
  assert.deepEqual(ratings, {
    "SG-3318": "Very high",
    "SG-3254": "High",
    "SG-5295": "High",
  });
  const capital = after.get("SG-3318");
  assert.equal(capital.disclosed, "2024-01-28");
  assert.equal(capital.regulatory.notified_pdpc, "2024-01-04");
  assert.equal(capital.updates[0].date, "2024-08-02");
  assert.equal(capital.impact.value, 2951);
  assert.match(capital.summary, /1,276/);
  assert.equal(capital.notified, null);
  assert.notEqual(capital.citations.impact, capital.citations.disclosed);
  const kingsforce = after.get("SG-5222");
  assert.equal(kingsforce.impact.unit, "records");
  assert.equal(kingsforce.profile.scale.people, null);
  assert.equal(kingsforce.geography.scope, "Unknown");
  assert.equal(after.get("SG-5148").occurred, "2017-12-09");
  assert.equal(after.get("SG-5148").disclosed, null);
  assert.equal(after.get("SG-5294").regulatory.notified_pdpc, null);
  assert.equal(after.get("SG-5155").notified, null);
  for (const id of ["SG-3388", "SG-5227", "SG-3338"]) {
    assert.equal(after.get(id).profile.exposure, "Loss of access");
    assert.equal(after.get(id).profile.severity, "Unassessed");
  }
});

test("The PDPC evidence corrections preserve chronology and separate affected groups", () => {
  const before = edition(12),
    after = edition(13);
  assert.equal(after.size, before.size);
  let changed = 0,
    information = 0;
  const ratings = {},
    detection = [],
    totals = [];
  for (const [id, r] of after) {
    const old = before.get(id);
    assert.equal(r.uuid, old.uuid);
    assert.equal(r.disclosed, old.disclosed);
    assert.equal(r.notified, old.notified);
    assert.deepEqual(r.regulatory, old.regulatory);
    if (JSON.stringify(r) !== JSON.stringify(old)) changed++;
    if (JSON.stringify(old.information) !== JSON.stringify(r.information))
      information++;
    if (JSON.stringify(old.impact) !== JSON.stringify(r.impact))
      totals.push(id);
    if (old.discovered !== r.discovered) detection.push(id);
    if (old.profile.severity !== r.profile.severity)
      ratings[id] = r.profile.severity;
  }
  assert.deepEqual([changed, information], [76, 64]);
  assert.deepEqual(detection, ["SG-5289"]);
  assert.equal(after.get("SG-5289").discovered, "2017-08-14");
  assert.deepEqual(totals, ["SG-3306"]);
  const school = after.get("SG-3306");
  assert.equal(school.impact, null);
  assert.deepEqual(
    school.figures.map((f) => [f.value, f.unit]),
    [
      [6222, "students"],
      [6225, "parents"],
    ],
  );
  assert.equal(school.profile.scale.people, 6222);
  assert.match(school.profile.scale.basis, /Students/);
  assert(!after.get("SG-3136").information.includes("Names"));
  const nss = after.get("SG-5155");
  assert.equal(nss.notified, null);
  assert.equal(nss.disclosed, null);
  assert.equal(nss.sources.at(-1).published, null);
  assert.match(nss.sources.at(-1).scope, /November 2020/);
  assert.equal(after.get("SG-3342").profile.severity, "Unassessed");
  assert.match(
    after.get("SG-3342").profile.facts.consequences[0].label,
    /139,000/,
  );
  assert.deepEqual(ratings, {
    "SG-3306": "Very high",
    "SG-5251": "High",
    "SG-5240": "Very high",
    "SG-3300": "Very high",
    "SG-3136": "High",
    "SG-3314": "High",
    "SG-5131": "High",
    "SG-3362": "High",
    "SG-3298": "Very high",
  });
});

test("Reported groups, notification recipients and people remain distinct", () => {
  const before = edition(13);
  const after = edition(14);
  const changed = [];
  for (const [id, record] of after) {
    const old = before.get(id);
    assert.equal(record.disclosed, old.disclosed);
    assert.equal(record.uuid, old.uuid);
    assert.equal(record.profile.severity, old.profile.severity);
    if (JSON.stringify(record) !== JSON.stringify(old)) changed.push(id);
  }
  assert.deepEqual(changed.sort(), [
    "SG-2001",
    "SG-2027",
    "SG-3172",
    "SG-3247",
    "SG-3280",
    "SG-5213",
  ]);
  const april = after.get("SG-2027");
  assert.equal(april.notified, "2024-04-19");
  assert.match(
    april.citations.notified,
    /moe\.gov\.sg\/news\/parliamentary-replies/,
  );
  assert.equal(april.impact, null);
  assert.equal(april.profile.scale.people, null);
  assert.deepEqual(
    april.figures.map((f) => [f.value, f.unit, f.qualifier, f.scope]),
    [
      [67000, "parents", "about", "Singapore service"],
      [22000, "school staff", "about", "Singapore service"],
    ],
  );
  assert.deepEqual(after.get("SG-2033"), before.get("SG-2033"));
  const cruise = after.get("SG-3247");
  assert.equal(cruise.impact.value, 6004);
  assert.deepEqual(
    cruise.figures.map((f) => f.value),
    [25, 440],
  );
  assert.match(cruise.summary, /notified 440 of those customers/);
  assert(cruise.information.includes("Password data"));
  assert.equal(cruise.profile.severity, "Unassessed");
  assert.equal(
    after.get("SG-3172").geography.population_scope,
    "Singapore service",
  );
  assert.equal(after.get("SG-3172").impact.value, 9);
  assert.equal(after.get("SG-3280").profile.scale.people, null);
  assert.equal(after.get("SG-2001").impact.value, 647);
  assert.equal(after.get("SG-5213").impact.qualifier, "about");
});

test("Combined estimates, participant notices and separate tuition cases retain their scope", () => {
  const before = edition(14);
  const after = edition(15);
  const changed = [];
  for (const [id, record] of after) {
    const old = before.get(id);
    if (JSON.stringify(record) === JSON.stringify(old)) continue;
    changed.push(id);
    for (const key of [
      "uuid",
      "disclosed",
      "occurred",
      "discovered",
      "notified",
      "impact",
      "regulatory",
    ])
      assert.deepEqual(record[key], old[key], id + " changed " + key);
    assert.deepEqual(record.profile.scale, old.profile.scale);
    assert.equal(record.profile.severity, old.profile.severity);
    assert.deepEqual(record.profile, derive(record, record.profile.facts));
    assert.equal(record.sources[0].role, "Official finding");
  }
  assert.deepEqual(changed.sort(), [
    "SG-3184",
    "SG-3339",
    "SG-4339",
    "SG-5250",
    "SG-5522",
  ]);
  const march = after.get("SG-3339"),
    october = after.get("SG-4339");
  assert.match(march.summary, /combined.*about 6,769,184/);
  assert.match(october.summary, /March and October incidents together/);
  for (const r of [march, october]) {
    assert.equal(r.impact, null);
    assert.equal(r.profile.scale.people, null);
    assert.equal(r.figures?.length ?? 0, 0);
    assert.match(r.geography.basis, /both websites/);
    assert.match(r.profile.facts.scope_note.label, /without assigning/);
  }
  const scal = after.get("SG-5250");
  assert.equal(scal.profile.scale.people, 3628);
  assert.equal(scal.notified, null);
  assert.deepEqual(
    scal.figures.map((f) => [f.value, f.qualifier, f.unit, f.scope]),
    [[27, "about", "participants", "Singapore service"]],
  );
  assert.match(scal.figures[0].label, /included in the 3,628/);
  assert(scal.information.includes("Employment"));
  assert(scal.information.includes("Addresses"));
  const tutors = after.get("SG-5522"),
    students = after.get("SG-3184");
  assert.match(tutors.summary, /business contact information/);
  assert.equal(tutors.impact.value, 4899);
  assert.equal(students.impact.value, 4625);
  assert.match(students.summary, /offered for sale/);
});

test("Edition 16 separates service scope, record counts and disputed notification dates", () => {
  const before = edition(15),
    after = edition(16);
  assert.equal(after.size, before.size);
  const changed = [];
  for (const [id, record] of after) {
    const old = before.get(id);
    if (JSON.stringify(old) === JSON.stringify(record)) continue;
    changed.push(id);
    for (const key of [
      "uuid",
      "disclosed",
      "occurred",
      "discovered",
      "notified",
    ])
      assert.equal(record[key], old[key], id + " changed " + key);
    assert.equal(record.regulatory.published, old.regulatory.published);
    assert.equal(record.profile.scale.people, old.profile.scale.people);
    assert.deepEqual(record.profile, derive(record, record.profile.facts));
    const { scope, population_scope } = record.geography;
    assert.deepEqual(footprint(record), { scope, population_scope });
    if (id !== "SG-4339")
      assert.equal(record.profile.severity, old.profile.severity);
  }
  assert.deepEqual(changed.sort(), [
    "SG-3100",
    "SG-3181",
    "SG-3351",
    "SG-4339",
    "SG-5201",
  ]);
  const pixlr = after.get("SG-4339");
  assert.deepEqual(pixlr.impact, {
    value: 1921141,
    unit: "user records",
    qualifier: "exact",
    scope: "Unknown",
  });
  assert.match(pixlr.citations.impact, /bleepingcomputer\.com\//);
  assert.equal(pixlr.profile.scale.people, null);
  assert.equal(pixlr.geography.population_scope, "Other figures only");
  assert.equal(pixlr.discovered, null);
  assert.equal(pixlr.profile.severity, "High");
  assert.deepEqual(pixlr.information, ["Email addresses", "Password data"]);
  assert.match(pixlr.profile.information_source, /to%20public\.pdf$/);
  assert.equal(after.get("SG-3339").impact, null);
  const ride = after.get("SG-3100");
  assert.equal(ride.profile.scale.people, 2);
  assert.equal(ride.geography.population_scope, "Singapore service");
  assert.equal(after.get("SG-3101").profile.scale.people, 120747);
  const hospital = after.get("SG-5201");
  assert.equal(hospital.profile.scale.people, 3539);
  assert.deepEqual(
    hospital.figures.map((f) => [f.value, f.unit]),
    [
      [1923, "people"],
      [9271, "emails"],
    ],
  );
  assert.equal(before.get("SG-3351").regulatory.notified_pdpc, "2023-07-04");
  assert.equal(after.get("SG-3351").regulatory.notified_pdpc, null);
  assert.equal(after.get("SG-3351").profile.scale.people, null);
  assert.equal(after.get("SG-3181").occurred, null);
  assert.equal(after.get("SG-3181").regulatory.penalty_sgd, 36000);
});

test("Edition 17 dates the alumni notice and separates confirmed access from risk", () => {
  const before = edition(16),
    after = edition(17);
  assert.equal(after.size, before.size);
  const changed = [];
  for (const [id, row] of after) {
    const prior = before.get(id);
    if (JSON.stringify(row) === JSON.stringify(prior)) continue;
    changed.push(id);
    assert.equal(row.uuid, prior.uuid);
    assert.deepEqual(row.regulatory, prior.regulatory);
    assert.equal(row.profile.scale.people, prior.profile.scale.people);
    assert.equal(row.profile.severity, prior.profile.severity);
    assert.deepEqual(row.profile, derive(row, row.profile.facts));
    assert.deepEqual(footprint(row), footprint(prior));
    if (id !== "SG-2003") {
      for (const key of [
        "disclosed",
        "occurred",
        "discovered",
        "notified",
        "impact",
        "figures",
      ])
        assert.deepEqual(row[key], prior[key], id + " changed " + key);
    }
  }
  assert.deepEqual(changed.sort(), [
    "SG-2003",
    "SG-3242",
    "SG-3261",
    "SG-5135",
    "SG-5290",
  ]);
  const alumni = after.get("SG-2003");
  assert.equal(before.get("SG-2003").disclosed, "2015-02-10");
  assert.equal(alumni.occurred, null);
  assert.equal(alumni.discovered, "2015-01-14");
  assert.equal(alumni.notified, "2015-02-05");
  assert.equal(alumni.disclosed, "2015-02-09");
  assert.match(alumni.citations.disclosed, /straitstimes\.com\//);
  assert.match(alumni.citations.notified, /channelnewsasia\.com\//);
  assert.equal(alumni.citations.discovered, alumni.citations.notified);
  assert.equal(alumni.profile.scale.people, 240);
  assert.equal(alumni.profile.scale.qualifier, "about");
  assert.equal(alumni.geography.population_scope, "Singapore service");
  assert(alumni.information.includes("Education"));
  const payroll = after.get("SG-3242");
  assert.equal(payroll.profile.exposure, "Loss of access");
  assert.equal(payroll.profile.severity, "Unassessed");
  assert(payroll.information.includes("Bank details"));
  assert.deepEqual(payroll.assessment.attributes, [
    "Availability",
    "Integrity",
  ]);
  assert.equal(payroll.profile.scale.qualifier, "about");
  assert.equal(payroll.profile.scale.people, 944);
  assert.equal(payroll.figures[0].value, 472);
  const mobile = after.get("SG-3261");
  assert.equal(mobile.profile.scale.people, 39);
  assert.equal(mobile.figures[0].value, 750);
  assert.match(mobile.summary, /Six users tried/);
  const video = after.get("SG-5135");
  assert.equal(video.impact, null);
  assert.match(video.summary, /removed the video/);
  const campaign = after.get("SG-5290");
  assert.equal(campaign.profile.scale.people, 403);
  assert.equal(campaign.figures[0].value, 1165);
  assert.equal(campaign.figures[0].unit, "people at risk");
  assert.match(campaign.geography.basis, /overlapped/);
});

test("Edition 18 separates messages, people and repeated access to the same records", () => {
  const before = edition(17),
    after = edition(18);
  assert.equal(after.size, before.size);
  const changed = [];
  for (const [id, row] of after) {
    const prior = before.get(id);
    if (JSON.stringify(row) === JSON.stringify(prior)) continue;
    changed.push(id);
    for (const key of [
      "uuid",
      "disclosed",
      "occurred",
      "discovered",
      "notified",
      "regulatory",
      "impact",
    ])
      assert.deepEqual(row[key], prior[key], id + " changed " + key);
    assert.deepEqual(row.profile.scale, prior.profile.scale);
    assert.equal(row.profile.severity, prior.profile.severity);
    assert.deepEqual(row.profile, derive(row, row.profile.facts));
    assert.deepEqual(footprint(row), footprint(prior));
  }
  assert.deepEqual(changed.sort(), [
    "SG-0035",
    "SG-3115",
    "SG-3165",
    "SG-5208",
    "SG-5229",
  ]);
  const club = after.get("SG-3165");
  assert.equal(club.assessment.asset, "Email");
  assert.equal(club.profile.scale.people, 467);
  assert.deepEqual(
    club.figures.map((v) => [v.value, v.unit]),
    [
      [600, "emails"],
      [155, "people"],
      [284, "people"],
      [28, "people"],
    ],
  );
  assert.equal(after.get("SG-5271").impact, null);
  const staff = after.get("SG-5208");
  assert.deepEqual(staff.assessment.attributes, ["Availability", "Integrity"]);
  assert.equal(staff.profile.exposure, "Loss of access");
  assert.equal(staff.profile.scale.qualifier, "about");
  assert.equal(staff.profile.severity, "Unassessed");
  assert.equal(staff.notified, null);
  assert.match(staff.profile.facts.scope_note.label, /By 7 September 2018/);
  const courses = after.get("SG-5229");
  assert.equal(courses.profile.scale.people, 304);
  assert(courses.information.includes("Addresses"));
  assert(courses.information.includes("Contact details"));
  assert.match(courses.summary, /2 May and again on 17 June 2019/);
  const employee = after.get("SG-0035");
  assert.equal(employee.assessment.asset, "Server");
  assert(employee.information.includes("Education"));
  assert.equal(employee.geography.population_scope, "Unknown");
  assert.equal(employee.notified, null);
  const event = after.get("SG-3115");
  assert.equal(event.assessment.actor, "Internal");
  assert.equal(event.assessment.action, "Error");
  assert.equal(event.profile.scale.people, 214);
});

test("Edition 19 separates discovery from disclosure and people from letters and links", () => {
  const before = edition(18),
    after = edition(19);
  assert.deepEqual([...after.keys()].sort(), [...before.keys()].sort());
  const changed = [];
  for (const [id, row] of after) {
    const old = before.get(id);
    if (JSON.stringify(row) === JSON.stringify(old)) continue;
    changed.push(id);
    for (const field of ["uuid", "occurred", "notified", "regulatory"])
      assert.deepEqual(row[field], old[field], id);
    if (id !== "SG-1284") assert.equal(row.discovered, old.discovered, id);
    if (id !== "SG-2014") assert.equal(row.disclosed, old.disclosed, id);
    if (id !== "SG-5288") assert.deepEqual(row.impact, old.impact, id);
    assert.equal(row.profile.scale.people, old.profile.scale.people, id);
    assert.deepEqual(row.profile, derive(row, row.profile.facts), id);
    assert.deepEqual(footprint(row), footprint(old), id);
    if (id !== "SG-1284")
      assert.equal(row.profile.severity, old.profile.severity, id);
    for (const s of old.sources)
      assert(
        row.sources.some((x) => x.url === s.url && x.published === s.published),
        id,
      );
  }
  assert.deepEqual(changed.sort(), [
    "SG-1284",
    "SG-2014",
    "SG-3180",
    "SG-5168",
    "SG-5288",
    "SG-5289",
  ]);
  const dcs = after.get("SG-1284");
  assert.equal(dcs.discovered, "2026-02-19");
  assert.equal(dcs.citations.discovered, dcs.regulatory.publication_url);
  assert.equal(dcs.notified, null);
  assert.equal(dcs.regulatory.notified_pdpc, "2026-02-20");
  assert.equal(dcs.profile.severity, "Very high");
  assert.equal(dcs.profile.exposure, "Copied or taken");
  assert.equal(dcs.profile.scale.people, 22076);
  assert.equal(dcs.geography.population_scope, "Unknown");
  assert.match(dcs.summary, /smaller group/);
  const telco = after.get("SG-2014");
  assert.equal(telco.disclosed, "2020-08-26");
  assert.equal(
    telco.sources.find((x) => x.url === telco.citations.disclosed).published,
    telco.disclosed,
  );
  assert.deepEqual(telco.information, ["Contact details"]);
  assert.equal(telco.profile.scale.people, null);
  const cdp = after.get("SG-3180");
  assert.equal(cdp.profile.scale.people, 211);
  assert.match(cdp.geography.comparisons[0].note, /presented for payment/);
  const aia = after.get("SG-5168");
  assert.equal(aia.impact.value, 244);
  assert.equal(aia.profile.scale.people, null);
  assert.deepEqual(
    aia.figures.map((f) => [f.value, f.unit]),
    [
      [245, "letters"],
      [243, "letters"],
      [1, "letters"],
    ],
  );
  const sim = after.get("SG-5288");
  assert.equal(sim.profile.scale.people, 292);
  assert.equal(sim.profile.scale.qualifier, "about");
  assert.deepEqual(
    sim.figures.map((f) => [f.value, f.unit]),
    [
      [333, "links"],
      [175, "links"],
    ],
  );
  const spize = after.get("SG-5289");
  assert.equal(spize.profile.exposure, "Publicly disclosed");
  assert(!spize.information.includes("Orders and bookings"));
  assert.equal(spize.occurred, null);
});

test("Edition 20 distinguishes personal data from document types and recovered letters from people", () => {
  const before = edition(19),
    after = edition(20);
  assert.deepEqual([...after.keys()].sort(), [...before.keys()].sort());
  const changed = [];
  for (const [id, row] of after) {
    const old = before.get(id);
    if (JSON.stringify(row) === JSON.stringify(old)) continue;
    changed.push(id);
    for (const key of [
      "uuid",
      "impact",
      "disclosed",
      "discovered",
      "notified",
      "regulatory",
    ])
      assert.deepEqual(row[key], old[key], id + " " + key);
    if (id !== "SG-3270") assert.equal(row.occurred, old.occurred, id);
    assert.deepEqual(row.profile, derive(row, row.profile.facts), id);
    assert.deepEqual(row.profile.scale, old.profile.scale, id);
    assert.deepEqual(footprint(row), footprint(old), id);
    if (id !== "SG-1292")
      assert.equal(row.profile.severity, old.profile.severity, id);
  }
  assert.deepEqual(changed.sort(), [
    "SG-1292",
    "SG-3153",
    "SG-3173",
    "SG-3206",
    "SG-3232",
    "SG-3270",
  ]);
  const group = after.get("SG-1292");
  assert.equal(group.profile.scale.people, 17626);
  assert.equal(group.geography.population_scope, "Unknown");
  assert.equal(group.occurred, null);
  assert.equal(group.notified, null);
  assert.equal(group.related.length, 8);
  assert.equal(group.profile.exposure, "Copied or taken");
  for (const field of [
    "Health context",
    "Financial data",
    "Bank details",
    "Email addresses",
  ])
    assert(group.information.includes(field));
  assert.equal(group.profile.severity, "Very high");
  const footage = after.get("SG-3153");
  assert.equal(footage.profile.scale.people, null);
  assert.equal(footage.assessment.actor, "Partner");
  assert.equal(footage.profile.exposure, "Copied or taken");
  assert.equal(footage.disclosed, null);
  const scan = after.get("SG-3173");
  assert.equal(scan.assessment.asset, "Email");
  assert.equal(scan.assessment.actor, "Internal");
  assert.equal(scan.profile.scale.people, 87);
  assert(scan.information.includes("Account information"));
  assert(!scan.information.includes("Financial data"));
  const letters = after.get("SG-3206");
  assert.equal(letters.profile.scale.people, 71);
  assert.deepEqual(
    letters.figures.map((f) => [f.value, f.unit]),
    [
      [42, "letters"],
      [67, "people"],
    ],
  );
  assert.deepEqual(letters.information, ["Names", "Identity documents"]);
  const doctors = after.get("SG-3232");
  assert.equal(doctors.profile.exposure, "Publicly disclosed");
  assert.equal(doctors.profile.scale.people, 134);
  assert.deepEqual(
    doctors.figures.map((f) => f.value),
    [129, 5],
  );
  assert.equal(doctors.notified, "2018-02-19");
  const hospital = after.get("SG-3270");
  assert.equal(hospital.occurred, "2019-02-12");
  assert.equal(
    hospital.citations.occurred,
    hospital.regulatory.publication_url,
  );
  assert.equal(hospital.assessment.actor, "Internal");
  assert.equal(hospital.profile.scale.people, 85);
  assert.equal(hospital.regulatory.notified_pdpc, "2019-02-14");
});

test("Drinkies is one reported event with a possible count on the Singapore service", () => {
  const before = edition(20);
  const { files } = unpack("data/editions/2026-12-18.1.json.gz");
  const { release, records } = JSON.parse(files["incidents.json"]);
  assert.equal(release.through, "2026-12-18");
  assert.equal(records.length, before.size + 1);
  for (const row of records)
    if (row.id !== "SG-0048") assert.deepEqual(row, before.get(row.id));
  const incident = records.find((row) => row.id === "SG-0048");
  assert.equal(incident.organisation, "Drinkies.sg");
  assert.equal(incident.status, "Reported");
  assert.equal(incident.disclosed, "2026-12-17T14:44:00+08:00");
  assert.equal(incident.discovered, "2026-12-04");
  assert.equal(incident.notified, null);
  assert.equal(incident.occurred, null);
  assert.equal(incident.sources.length, 3);
  assert.deepEqual(incident.impact, {
    unit: "people",
    value: 38000,
    qualifier: "possibly about",
    scope: "Singapore service",
  });
  assert.deepEqual(incident.profile, derive(incident, incident.profile.facts));
  assert.equal(incident.profile.exposure, "Possible exposure");
  assert.equal(incident.profile.scale.people, null);
  assert.equal(incident.profile.severity, "Unassessed");
  assert.equal(
    JSON.parse(files["notices.json"]).find((row) => row.id === incident.id)
      .review.stage,
    "Contact confirmed",
  );
});

test("Staff, applicants and email recipients retain separate denominators", () => {
  const load = (version) => {
    const { files } = unpack(
      "data/editions/2026-12-18." + version + ".json.gz",
    );
    return new Map(
      JSON.parse(files["incidents.json"]).records.map((r) => [r.id, r]),
    );
  };
  const before = load(1),
    after = load(2);
  const changed = [3158, 3220, 3236, 3259, 3336, 5150].map((n) => "SG-" + n);
  assert.equal(after.size, before.size);
  for (const [id, r] of after) {
    const old = before.get(id);
    if (!changed.includes(id)) {
      assert.deepEqual(r, old);
      continue;
    }
    assert.equal(r.uuid, old.uuid);
    assert.equal(r.disclosed, null);
    assert.deepEqual(r.regulatory, old.regulatory);
    assert.deepEqual(r.impact, old.impact);
    assert.deepEqual(r.profile.scale, old.profile.scale);
    assert.equal(r.profile.severity, old.profile.severity);
    assert.deepEqual(r.profile, derive(r, r.profile.facts));
    assert.equal(r.geography.population_scope, old.geography.population_scope);
    if (id !== "SG-3158") assert.equal(r.occurred, old.occurred);
  }
  const forms = after.get("SG-3158");
  assert.equal(before.get(forms.id).occurred, "2020-11-25");
  assert.equal(forms.occurred, null);
  assert.equal(forms.citations.occurred, undefined);
  assert.match(forms.summary, /25 November 2020/);
  assert.match(forms.summary, /2016/);
  assert.equal(forms.profile.scale.people, 13);
  assert.equal(after.get("SG-4158").profile.scale.people, 54);
  assert.equal(after.get("SG-3220").assessment.action, "Error");
  assert.equal(after.get("SG-3220").profile.exposure, "Access or sharing");
  assert.ok(after.get("SG-3236").information.includes("Names"));
  for (const [id, people, value, unit] of [
    ["SG-3236", 17, 123, "recipients"],
    ["SG-3259", 68, 137, "emails"],
  ]) {
    const r = after.get(id);
    assert.equal(r.profile.scale.people, people);
    assert.equal(r.figures.length, 1);
    assert.equal(r.figures[0].value, value);
    assert.equal(r.figures[0].unit, unit);
    assert.equal(r.figures[0].source, r.regulatory.publication_url);
  }
  const servers = after.get("SG-3336");
  assert.equal(servers.assessment.asset, "Server");
  assert.equal(servers.profile.exposure, "Loss of access");
  assert.equal(servers.profile.scale.people, 10000);
  assert.equal(servers.geography.population_scope, "Unknown");
  const association = after.get("SG-5150");
  assert.equal(association.profile.scale.people, null);
  assert.equal(association.sources.at(-1).publisher, "The Business Times");
  assert.equal(association.regulatory.notified_pdpc, null);
});

test("Moncler payroll fields, Medinet access and the two distinct client pairs", () => {
  const load = (version) => {
    const { files } = unpack(
      "data/editions/2026-12-18." + version + ".json.gz",
    );
    return new Map(
      JSON.parse(files["incidents.json"]).records.map((r) => [r.id, r]),
    );
  };
  const before = load(2),
    after = load(3);
  const revised = [
    "SG-0022",
    "SG-3100",
    "SG-3149",
    "SG-3362",
    "SG-5113",
    "SG-5142",
    "SG-6142",
  ];
  assert.equal(after.size, before.size);
  for (const [id, r] of after) {
    const old = before.get(id);
    if (!revised.includes(id)) {
      assert.deepEqual(r, old);
      continue;
    }
    for (const key of [
      "uuid",
      "regulatory",
      "impact",
      "disclosed",
      "occurred",
      "discovered",
      "notified",
    ])
      assert.deepEqual(r[key], old[key]);
    assert.deepEqual(r.profile, derive(r, r.profile.facts));
    if (id !== "SG-6142") assert.deepEqual(r.profile.scale, old.profile.scale);
    if (id !== "SG-3362")
      assert.equal(r.profile.severity, old.profile.severity);
    assert.equal(r.geography.population_scope, footprint(r).population_scope);
  }
  const moncler = after.get("SG-3362");
  assert.equal(moncler.assessment.asset, "Database");
  assert.deepEqual(
    moncler.figures.map((x) => [x.value, x.unit]),
    [
      [8561, "customers"],
      [9, "employees"],
    ],
  );
  assert.equal(moncler.profile.scale.people, 8570);
  assert.equal(moncler.geography.population_scope, "Unknown");
  for (const field of ["Email addresses", "Health context", "Bank details"])
    assert.ok(moncler.information.includes(field));
  assert.equal(moncler.profile.severity, "Very high");
  assert.match(moncler.profile.facts.scope_note.label, /nine employees/);
  const medinet = after.get("SG-0022");
  assert.equal(medinet.assessment.asset, "Unknown");
  assert.equal(medinet.assessment.source, medinet.updates[0].source);
  assert.equal(medinet.updates[0].date, "2026-12-11");
  assert.match(medinet.updates[0].text, /no evidence of direct access/);
  assert.equal(medinet.profile.severity, "Unassessed");
  assert.equal(after.get("SG-3149").profile.scale.people, null);
  assert.equal(after.get("SG-3149").category, "Unauthorised disclosure");
  const school = after.get("SG-5113");
  assert.equal(school.profile.scale.people, 45);
  assert.deepEqual(
    school.figures.map((f) => f.value),
    [15, 30, 5],
  );
  const ride = after.get("SG-3100");
  assert.ok(ride.information.includes("Images and video"));
  assert.match(ride.summary, /closed group/);
  const pair = after.get("SG-5142"),
    others = after.get("SG-6142");
  assert.equal(pair.profile.scale.people, 2);
  assert.equal(pair.figures[0].unit, "emails");
  assert.equal(pair.occurred, "2017-08-28");
  assert.equal(others.occurred, "2017-09-29");
  assert.equal(before.get(others.id).profile.scale.people, null);
  assert.equal(others.impact.unit, "clients");
  assert.equal(others.profile.scale.people, 2);
  assert.equal(others.geography.population_scope, "Unknown");
});

test("MyRepublic document groups overlap and JP Pepperdine membership measures risk", () => {
  const records = (version) => {
    const { files } = unpack(
      "data/editions/2026-12-18." + version + ".json.gz",
    );
    return new Map(
      JSON.parse(files["incidents.json"]).records.map((r) => [r.id, r]),
    );
  };
  const before = records(3);
  const after = records(4);
  assert.equal(after.size, before.size);
  for (const [id, r] of after) {
    const old = before.get(id);
    if (!["SG-2022", "SG-5108"].includes(id)) {
      assert.deepEqual(r, old);
      continue;
    }
    for (const key of [
      "uuid",
      "disclosed",
      "occurred",
      "discovered",
      "notified",
      "geography",
    ]) {
      assert.deepEqual(r[key], old[key]);
    }
    assert.equal(r.profile.scale.people, old.profile.scale.people);
    assert.deepEqual(r.profile, derive(r, r.profile.facts));
    assert.equal(r.profile.severity, "High");
  }

  const telco = after.get("SG-2022");
  assert.equal(telco.disclosed, "2021-09-10");
  assert.equal(telco.regulatory.notified_pdpc, "2021-09-01");
  assert.equal(
    claims(telco).find((c) => c.key === "notified_pdpc").url,
    telco.regulatory.publication_url,
  );
  assert.equal(telco.assessment.actor, "External");
  assert.equal(telco.profile.exposure, "Copied or taken");
  assert.equal(telco.profile.scale.people, 79388);
  assert.equal(telco.geography.population_scope, "Singapore-specific");
  assert.deepEqual(
    telco.figures.map((f) => f.value),
    [75026, 4362, 3631],
  );
  assert.match(telco.figures[2].label, /included in the total/);

  const members = after.get("SG-5108");
  assert.equal(members.disclosed, null);
  assert.equal(members.regulatory.published, "2017-01-25");
  assert.equal(members.profile.exposure, "Publicly disclosed");
  assert.equal(members.impact.value, 30000);
  assert.equal(members.impact.unit, "members at risk");
  assert.equal(members.profile.scale.people, null);
  assert.equal(members.geography.population_scope, "Other figures only");
});

test("Keep risk subsets, notice dates and original disclosure sources separate", () => {
  const records = (version) => {
    const { files } = unpack(
      "data/editions/2026-12-18." + version + ".json.gz",
    );
    return new Map(
      JSON.parse(files["incidents.json"]).records.map((r) => [r.id, r]),
    );
  };
  const before = records(4);
  const after = records(5);
  assert.equal(before.size, after.size);
  for (const [id, r] of after) {
    const old = before.get(id);
    if (!["SG-0006", "SG-1285", "SG-1289", "SG-2012", "SG-3316"].includes(id)) {
      assert.deepEqual(r, old);
      continue;
    }
    for (const key of ["uuid", "disclosed", "impact", "regulatory"]) {
      assert.deepEqual(r[key], old[key]);
    }
    if (id !== "SG-2012") assert.equal(r.notified, old.notified);
    if (id !== "SG-3316") assert.equal(r.discovered, old.discovered);
    assert.deepEqual(r.profile.scale, old.profile.scale);
    assert.deepEqual(r.profile, derive(r, r.profile.facts));
    assert.equal(r.geography.population_scope, old.geography.population_scope);
  }
  const staff = after.get("SG-1285");
  assert.equal(staff.occurred, "2025-06-23");
  assert.equal(staff.citations.occurred, staff.regulatory.publication_url);
  assert.equal(staff.regulatory.notified_pdpc, "2025-08-27");
  assert.equal(staff.profile.scale.people, 21421);
  assert.deepEqual(
    staff.figures.map((f) => [f.value, f.qualifier, f.unit, f.scope]),
    [[2514, "about", "people", "Unknown"]],
  );
  assert.match(staff.figures[0].label, /included in the total/);
  for (const field of [
    "Health context",
    "Identity documents",
    "Financial data",
    "Dates of birth",
    "Images and video",
  ])
    assert.ok(staff.information.includes(field));
  assert.equal(staff.profile.exposure, "Copied or taken");
  assert.equal(staff.profile.severity, "Very high");
  const crm = after.get("SG-1289");
  assert.equal(crm.profile.scale.people, 9886);
  assert.equal(crm.assessment.asset, "Server");
  assert.ok(crm.information.includes("Email addresses"));
  assert.equal(crm.profile.exposure, "Loss of access");
  assert.equal(crm.profile.severity, "Unassessed");
  assert.equal(crm.occurred, null);
  assert.match(
    crm.profile.facts.scope_note.label,
    /notified the three organisations/,
  );
  const membership = after.get("SG-3316");
  assert.equal(membership.occurred, null);
  assert.equal(membership.discovered, "2024-04-25");
  assert.equal(membership.notified, null);
  assert.equal(membership.profile.exposure, "Copied or taken");
  assert.equal(membership.profile.severity, "Very high");
  assert.equal(membership.profile.scale.people, 8126);
  const shop = after.get("SG-2012");
  assert.equal(shop.notified, "2019-07-29");
  assert.equal(shop.assessment.asset, "Database");
  assert.ok(shop.information.includes("Dates of birth"));
  assert.equal(shop.profile.scale.people, null);
  const diners = after.get("SG-0006");
  assert.equal(
    diners.citations.disclosed,
    diners.sources.find(
      (s) =>
        s.publisher === "The Straits Times" && s.published === "2026-12-09",
    ).url,
  );
  assert.ok(diners.information.includes("Email addresses"));
  assert.equal(diners.notified, "2026-12-09");
  assert.equal(diners.profile.scale.people, 340000);
  assert.deepEqual(
    diners.figures.map((f) => [f.value, f.unit]),
    [
      [74, "accounts"],
      [1700, "diners"],
    ],
  );
  assert.match(diners.summary, /confirmed on 1 December/);
});

test("Separate first-party discovery, exposure scope and public dates in the 2019–25 review", () => {
  const lookup = (version) => {
    const { files } = unpack("data/editions/2026-12-18." + version + ".json.gz");
    return new Map(JSON.parse(files["incidents.json"]).records.map((r) => [r.id, r]));
  };
  const before = lookup(5), after = lookup(6);
  const revised = [];
  assert.equal(after.size, before.size);
  for (const [id, row] of after) {
    const old = before.get(id);
    if (row.revisions?.at(-1)?.edition !== "2026-12-18.6") {
      assert.deepEqual(row, old);
      continue;
    }
    revised.push(id);
    assert.deepEqual(row.profile, derive(row, row.profile.facts));
    assert.deepEqual(row.profile.scale, old.profile.scale);
    assert.equal(row.profile.severity, old.profile.severity);
    for (const key of ["uuid","disclosed","regulatory","impact","notified","occurred"])
      assert.deepEqual(row[key], old[key]);
    if (id !== "SG-3384") assert.equal(row.discovered,old.discovered);
  }
  assert.equal(revised.length,17);
  const law = after.get("SG-3384");
  assert.equal(law.discovered, "2024-07-31");
  assert.equal(law.disclosed, null);
  assert.equal(law.citations.discovered,"https://scwlaw.com.sg/announcements/");
  assert.equal(law.sources.at(-1).date_basis,"Page updated");
  assert.equal(law.sources.at(-1).published,"2024-11-21");
  const courier = after.get("SG-3332");
  assert.equal(courier.figures[0].unit,"images");
  assert.equal(courier.profile.scale.people,6337);
  const auction = after.get("SG-5292");
  assert.equal(auction.figures[0].value,3380);
  assert.equal(auction.profile.scale.people,8750);
  assert.match(after.get("SG-3349").geography.population_group,/encrypted/);
  assert(after.get("SG-3230").related.includes("NovenaMRI"));
  assert.doesNotMatch(after.get("SG-3254").title,/delivery/);
  assert.equal(after.get("SG-3378").summary.split("Quadrant notified").length,2);
});

test("Separate private warnings, public dates and overlapping jobseeker groups", () => {
  const saved = (version) => {
    const { files } = unpack("data/editions/2026-12-18." + version + ".json.gz");
    return new Map(
      JSON.parse(files["incidents.json"]).records.map((r) => [r.id, r]),
    );
  };
  const before = saved(6), after = saved(7);
  const revised = [];
  assert.equal(before.size, after.size);
  for (const [id, row] of after) {
    const old = before.get(id);
    if (row.revisions?.at(-1)?.edition !== "2026-12-18.7") {
      assert.deepEqual(row, old);
      continue;
    }
    revised.push(id);
    for (const key of ["uuid", "occurred", "disclosed", "notified", "regulatory", "impact"])
      assert.deepEqual(row[key], old[key]);
    if (id !== "SG-3126") assert.equal(row.discovered, old.discovered);
    assert.deepEqual(row.profile, derive(row, row.profile.facts));
    assert.deepEqual(row.profile.scale, old.profile.scale);
    assert.equal(row.profile.severity, old.profile.severity);
    assert.deepEqual(footprint(row), footprint(old));
  }
  assert.deepEqual(revised.sort(), [
    "SG-0043", "SG-0044", "SG-0047", "SG-3126", "SG-3137",
    "SG-3343", "SG-5141", "SG-5176", "SG-5240", "SG-5295",
  ]);
  const aviva = after.get("SG-3126");
  assert.equal(aviva.discovered, "2016-03-08");
  assert.equal(aviva.citations.discovered, aviva.regulatory.publication_url);
  assert.equal(aviva.notified, "2016-03-11");
  assert.equal(aviva.disclosed, null);
  assert.equal(aviva.impact.value, 8022);
  assert.equal(aviva.figures[0].value, 7794);
  const applicants = after.get("SG-3343");
  assert.equal(applicants.profile.scale.people, 1798);
  assert.deepEqual(
    applicants.figures.map((f) => f.value),
    [1685, 715, 1551, 176, 8, 453, 219, 501],
  );
  assert.ok(applicants.figures.every((f) =>
    f.source === applicants.citations.impact && f.scope === "Unknown",
  ));
  assert.equal(after.get("SG-0043").assessment.action, "Hacking");
  const june = after.get("SG-0044");
  assert.equal(june.assessment.asset, "Server");
  assert.equal(june.figures[0].value, 9122);
  assert.equal(june.profile.scale.people, null);
  assert.equal(after.get("SG-0047").profile.exposure, "Copied or taken");
  assert.equal(after.get("SG-3137").impact, null);
  assert.equal(after.get("SG-5141").notified, null);
  assert.equal(after.get("SG-5176").discovered, null);
  assert.equal(after.get("SG-5240").assessment.asset, "Server");
  assert.equal(after.get("SG-5295").occurred, null);
});

test("December notices separate retailers and recurring brands while updating JCU in place", () => {
  function snapshot(version) {
    const { files } = unpack("data/editions/" + version + ".json.gz");
    return new Map(JSON.parse(files["incidents.json"]).records.map((r) => [r.id, r]));
  }
  const before = snapshot("2026-12-18.7");
  const after = snapshot("2026-12-19.1");
  assert.equal(after.size, before.size + 4);
  for (const [id, old] of before) {
    if (id !== "SG-0005") assert.deepEqual(after.get(id), old);
  }
  const jcu = after.get("SG-0005");
  for (const field of ["uuid", "disclosed", "discovered", "notified"])
    assert.equal(jcu[field], before.get(jcu.id)[field]);
  assert.equal(jcu.disclosed, "2026-12-10");
  assert(jcu.updates.some(u => u.date === "2026-12-18" && /staff/.test(u.text)));
  for (const [id, org, day, status] of [
    ["SG-0049", "MyRepublic", "18", "Confirmed"],
    ["SG-0050", "Seedly", "18", "Confirmed"],
    ["SG-0051", "Robinsons", "17", "Reported"],
    ["SG-0052", "Beyond The Vines", "18", "Confirmed"],
  ]) {
    assert(!before.has(id));
    const r = after.get(id);
    assert.equal(r.organisation, org);
    assert.equal(r.disclosed.slice(0, 10), "2026-12-" + day);
    assert.equal(r.status, status);
    assert.equal(r.impact, null);
    assert.equal(r.profile.scale.people, null);
    assert.deepEqual(r.profile, derive(r, r.profile.facts));
  }
  assert.equal(after.get("SG-2022").impact.value, 79388);
  assert.equal(after.get("SG-0049").discovered, "2026-12-14");
  for (const id of ["SG-0051", "SG-0052"])
    assert.equal(after.get(id).profile.facts.suppliers[0].provider, "Yotpo");
  const vines = after.get("SG-0052");
  assert.notEqual(vines.citations.disclosed, vines.citations.notified);
  assert.equal(vines.sources.find(s => s.url === vines.citations.disclosed).publisher, "SG Kopitiam");
});

test("Four-week review separates search counts, address changes and later reports", () => {
  const snapshot = (n) => {
    const { files } = unpack("data/editions/2026-12-19." + n + ".json.gz");
    return new Map(JSON.parse(files["incidents.json"]).records.map(r => [r.id, r]));
  };
  const before = snapshot(1);
  const after = snapshot(2);
  assert.deepEqual([...after.keys()].filter(id => !before.has(id)).sort(), ["SG-0053", "SG-0054"]);
  for (const [id, old] of before) {
    const r = after.get(id);
    assert.equal(r.uuid, old.uuid);
    assert.deepEqual(r.impact, old.impact);
    if (id !== "SG-5520") assert.equal(r.disclosed, old.disclosed);
    assert.deepEqual(r.regulatory, old.regulatory);
  }
  const h = after.get("SG-0053"), ica = after.get("SG-0054");
  assert.equal(h.occurred, "2023-04-11");
  assert.equal(h.disclosed, "2026-12-03T12:57:00+08:00");
  assert.deepEqual([h.impact.value, h.impact.unit, h.profile.scale.people], [2341, "searches", null]);
  assert.equal(ica.disclosed, "2025-01-11");
  assert.equal(ica.profile.scale.people, 71);
  assert(ica.updates.some(u => u.date === "2026-12-17" && /55/.test(u.text)));
  assert.equal(after.get("SG-5520").occurred, "2022-08-30");
  assert.equal(after.get("SG-5520").disclosed, "2024-08-05T13:49:00+08:00");
  assert.equal(after.get("SG-1453").occurred, null);
  assert(after.get("SG-1453").updates.some(u => u.date === "2026-03-30"));
  const rajah = after.get("SG-0033");
  assert.deepEqual(rajah.figures.map(f => [f.value, f.qualifier]), [[21000, "up to"], [6, "up to"]]);
  assert.equal(rajah.profile.scale.people, null);
  assert.equal(rajah.profile.severity, "Very high");
  assert(!after.get("SG-0003").updates.some(u => u.date === "2026-12-15"));
  for (const [a, b] of [["SG-3332", "SG-5221"], ["SG-5221", "SG-3332"]])
    assert(after.get(a).related.includes(after.get(b).organisation));
});

test("Customer emails, public disclosures and the scope of employee data theft stay separate", () => {
  const snapshot = (n) => {
    const { files } = unpack("data/editions/2026-12-19." + n + ".json.gz");
    return new Map(
      JSON.parse(files["incidents.json"]).records.map((r) => [r.id, r]),
    );
  };
  const before = snapshot(2);
  const after = snapshot(3);
  const changed = ["SG-0037", "SG-0049", "SG-3187", "SG-3345", "SG-5296"];
  assert.deepEqual([...after.keys()].sort(), [...before.keys()].sort());
  for (const [id, old] of before) {
    const r = after.get(id);
    if (!changed.includes(id)) assert.deepEqual(r, old);
    else {
      assert.notDeepEqual(r, old);
      assert.deepEqual(r.profile, derive(r, r.profile.facts));
      assert.equal(r.profile.severity, old.profile.severity);
      assert.deepEqual(r.profile.scale, old.profile.scale);
      assert.equal(
        r.geography.population_scope,
        old.geography.population_scope,
      );
    }
    for (const field of [
      "uuid",
      "disclosed",
      "occurred",
      "discovered",
      "regulatory",
      "impact",
    ])
      assert.deepEqual(r[field], old[field]);
    if (id !== "SG-0049") assert.equal(r.notified, old.notified);
  }
  const mobile = after.get("SG-0049");
  assert.equal(before.get(mobile.id).notified, null);
  assert.equal(mobile.notified, "2026-12-17");
  assert.equal(mobile.disclosed, "2026-12-18");
  assert.equal(
    mobile.citations.notified,
    "https://myrepublic.net/sg/data-breach-faq/",
  );
  assert.equal(
    mobile.sources.find((s) => s.url === mobile.citations.notified).date_basis,
    "Page updated",
  );
  assert.equal(mobile.profile.scale.people, null);
  const toll = after.get("SG-5296");
  assert.match(toll.summary, /less than 2%/);
  assert.match(
    toll.summary,
    /no evidence that the attacker took those employee records/,
  );
  assert.equal(toll.profile.scale.people, 1748);
  assert.equal(toll.profile.exposure, "Loss of access");
  assert.match(toll.geography.basis, /no breakdown by residence/);
  assert.equal(after.get("SG-3187").discovered, null);
  assert(!after.get("SG-3345").information.includes("Dates of birth"));
  const lian = after.get("SG-0037");
  assert.equal(lian.occurred, null);
  for (const field of [
    "Bank details",
    "Dates of birth",
    "Email addresses",
    "Education",
  ])
    assert(lian.information.includes(field));
});

test("Public access, affected people and evidence of misuse stay distinct in the 19 December review", () => {
  const read = (n) => {
    const { files } = unpack("data/editions/2026-12-19." + n + ".json.gz");
    return new Map(
      JSON.parse(files["incidents.json"]).records.map((r) => [r.id, r]),
    );
  };
  const before = read(4);
  const after = read(5);
  assert.deepEqual([...after.keys()].sort(), [...before.keys()].sort());
  const changed = [
    "SG-3106", "SG-3127", "SG-3332", "SG-3409", "SG-5146", "SG-5211",
  ];
  for (const [id, r] of after) {
    const old = before.get(id);
    if (!changed.includes(id)) {
      assert.deepEqual(r, old);
      continue;
    }
    assert.notDeepEqual(r, old);
    for (const field of [
      "uuid", "impact", "figures", "geography", "status", "occurred",
      "discovered", "notified", "disclosed", "regulatory", "citations",
    ]) {
      assert.deepEqual(r[field], old[field], id + " " + field);
    }
    assert.deepEqual(r.profile, derive(r, r.profile.facts));
    assert.deepEqual(r.profile.scale, old.profile.scale);
    if (id !== "SG-3106") assert.equal(r.profile.severity, old.profile.severity);
  }
  const ies = after.get("SG-3106");
  const statement = ies.sources.find((s) => s.url === ies.profile.information_source);
  assert.equal(statement.published, "2016-04-21");
  assert.equal(statement.publisher, "The Business Times");
  assert.ok(ies.information.includes("Contact details"));
  assert.equal(ies.profile.exposure, "Publicly disclosed");
  assert.equal(ies.profile.severity, "High");
  assert.equal(ies.profile.scale.people, null);
  const wts = after.get("SG-3127");
  assert.equal(wts.profile.exposure, "Publicly disclosed");
  assert.equal(wts.impact.value, 2472);
  assert.deepEqual(wts.figures.map((f) => f.value), [2223, 3764]);
  for (const id of ["SG-3106", "SG-3332", "SG-3409"]) {
    assert.equal(after.get(id).assessment.asset, "Server");
  }
  assert.equal(after.get("SG-3409").profile.exposure, "Loss of access");
  assert.equal(after.get("SG-5146").impact.value, 815);
  assert.match(after.get("SG-5146").summary, /no evidence of misuse/);
  assert.equal(after.get("SG-5211").assessment.asset, "Application");
  assert.deepEqual(after.get("SG-5212"), before.get("SG-5212"));
});

test("Service estimates, published samples and employee notices retain their scope", () => {
  const load = (n) => {
    const { files } = unpack("data/editions/2026-12-19." + n + ".json.gz");
    return {
      rows: new Map(JSON.parse(files["incidents.json"]).records.map((r) => [r.id, r])),
      notices: new Map(JSON.parse(files["notices.json"]).map((n) => [n.id, n])),
    };
  };
  const before = load(5);
  const after = load(6);
  const changed = [
    "SG-0009", "SG-1290", "SG-1297", "SG-1453", "SG-3337", "SG-5151", "SG-5161",
  ];
  assert.deepEqual([...after.rows.keys()].sort(), [...before.rows.keys()].sort());
  for (const [id, r] of after.rows) {
    const old = before.rows.get(id);
    if (["SG-1290", "SG-5161"].includes(id)) {
      assert.equal(after.notices.get(id).review.stage, "Contact confirmed");
      assert.equal(r.notified, null);
    } else {
      assert.deepEqual(after.notices.get(id).review, before.notices.get(id).review);
    }
    if (["SG-1290", "SG-1297"].includes(id)) {
      assert.match(after.notices.get(id).precautions.join(" "), /bank/);
    } else {
      assert.deepEqual(after.notices.get(id).precautions, before.notices.get(id).precautions);
    }
    if (!changed.includes(id)) {
      assert.deepEqual(r, old);
      continue;
    }
    assert.notDeepEqual(r, old);
    for (const field of [
      "uuid", "status", "occurred", "discovered", "notified", "disclosed",
      "regulatory", "citations", "updates",
    ]) {
      assert.deepEqual(r[field], old[field], id + " " + field);
    }
    const impact = { ...old.impact };
    if (id === "SG-1297") impact.qualifier = "possibly about";
    assert.deepEqual(r.impact, impact);
    assert.deepEqual(r.profile, derive(r, r.profile.facts));
    assert.deepEqual(r.profile.scale, old.profile.scale);
    assert.deepEqual(footprint(r), footprint(old));
    if (id !== "SG-1290") assert.equal(r.profile.severity, old.profile.severity);
  }
  const broker = after.rows.get("SG-0009");
  assert.equal(broker.impact.value, 85000);
  assert.deepEqual(broker.figures.map((f) => [f.value, f.unit]), [
    [82600, "customers"], [2400, "applicants"],
  ]);
  assert.ok(broker.figures.every((f) =>
    f.qualifier === "possibly about" && f.scope === "Unknown" &&
    broker.sources.some((s) => s.role === "Issuer filing" && s.url === f.source),
  ));
  const staff = after.rows.get("SG-1297");
  assert.equal(staff.impact.value, 3000);
  assert.equal(staff.profile.scale.people, 73);
  assert.equal(staff.profile.severity, "Unassessed");
  const cafe = after.rows.get("SG-1290");
  assert.equal(cafe.profile.exposure, "Copied or taken");
  assert.equal(cafe.profile.severity, "Very high");
  assert.ok(cafe.information.includes("Bank details"));
  assert.equal(after.rows.get("SG-1453").profile.exposure, "Possible exposure");
  assert.equal(after.rows.get("SG-3337").profile.exposure, "Loss of access");
  assert.equal(after.rows.get("SG-5151").impact.value, 671);
  const payroll = after.rows.get("SG-5161");
  assert.equal(payroll.impact.value, 616);
  assert.deepEqual(payroll.figures.map((f) => f.value), [400, 162, 54]);
  assert.ok(payroll.figures.every((f) =>
    f.unit === "employees" && f.qualifier === "exact" && f.scope === "Unknown",
  ));
  for (const id of ["SG-1290", "SG-1297", "SG-1453", "SG-3337", "SG-5161"]) {
    assert.equal(after.rows.get(id).assessment.asset, "Server");
  }
});

test("December evidence review keeps discovery, contact and public dates separate", () => {
  const snapshot = (n) => {
    const { files } = unpack("data/editions/2026-12-19." + n + ".json.gz");
    return {
      rows: new Map(JSON.parse(files["incidents.json"]).records.map((r) => [r.id, r])),
      notices: new Map(JSON.parse(files["notices.json"]).map((r) => [r.id, r.review])),
    };
  };
  const before = snapshot(6);
  const after = snapshot(7);
  const changed = [
    "SG-1294", "SG-3105", "SG-3298", "SG-3323", "SG-3358", "SG-5114",
  ];
  assert.deepEqual([...after.rows.keys()].sort(), [...before.rows.keys()].sort());
  for (const [id, row] of after.rows) {
    const old = before.rows.get(id);
    if (!["SG-1294", "SG-3105"].includes(id)) {
      assert.deepEqual(after.notices.get(id), before.notices.get(id));
    }
    if (!changed.includes(id)) {
      assert.deepEqual(row, old);
      continue;
    }
    assert.notDeepEqual(row, old);
    for (const key of [
      "uuid", "impact", "figures", "regulatory", "disclosed", "notified",
      "occurred", "status", "updates",
    ]) {
      assert.deepEqual(row[key], old[key], id + " " + key);
    }
    assert.equal(row.disclosed, null);
    if (id !== "SG-5114") assert.equal(row.discovered, old.discovered);
    assert.deepEqual(row.profile, derive(row, row.profile.facts));
    assert.deepEqual(row.profile.scale, old.profile.scale);
    assert.deepEqual(footprint(row), footprint(old));
    if (id !== "SG-1294") assert.equal(row.profile.severity, old.profile.severity);
  }
  const employees = after.rows.get("SG-1294");
  assert.equal(employees.profile.exposure, "Copied or taken");
  assert.ok(employees.information.includes("Financial data"));
  assert.equal(employees.profile.severity, "Very high");
  assert.equal(employees.notified, null);
  assert.equal(after.notices.get(employees.id).stage, "Contact confirmed");
  const exams = after.rows.get("SG-3105");
  assert.equal(exams.impact.value, 1906);
  assert.equal(exams.notified, "2017-11-29");
  assert.equal(after.notices.get(exams.id).stage, "Direct notice");
  assert.ok(exams.information.includes("Education"));
  assert.match(exams.geography.population_group, /candidates/);
  const agency = after.rows.get("SG-5114");
  assert.equal(agency.discovered, "2015-12-31");
  assert.equal(agency.citations.discovered, agency.regulatory.publication_url);
  assert.equal(agency.regulatory.published, "2017-01-25");
  assert.equal(agency.impact.value, 1765);
  assert.equal(agency.geography.comparisons[0].relation, "Same figure");
  assert.equal(agency.sources.find((s) => s.role === "Issuer filing").published, "2018-06-25");
  assert.ok(agency.information.includes("Email addresses"));
  for (const id of ["SG-3298", "SG-3323"]) {
    assert.equal(after.rows.get(id).assessment.asset, "Application");
  }
  assert.equal(after.rows.get("SG-3358").assessment.asset, "Server");
  assert.equal(after.rows.get("SG-3358").profile.exposure, "Loss of access");
});


test("December 19.8 separates the IKEA mailing from later incidents and preserves group boundaries", () => {
  const edition = (version) => {
    const { files } = unpack("data/editions/2026-12-19." + version + ".json.gz");
    const rows = JSON.parse(files["incidents.json"]).records;
    const notices = JSON.parse(files["notices.json"]);
    return {
      records: new Map(rows.map((r) => [r.id, r])),
      notices: new Map(notices.map((r) => [r.id, r.review])),
    };
  };
  const before = edition(7);
  const after = edition(8);
  const changes = ["SG-1283", "SG-1286", "SG-2013", "SG-3093", "SG-3395", "SG-5130"];
  assert.deepEqual([...after.records.keys()].sort(), [...before.records.keys()].sort());
  for (const [id, row] of after.records) {
    const old = before.records.get(id);
    if (["SG-1283", "SG-1286", "SG-2013", "SG-3093"].includes(id)) {
      assert.equal(after.notices.get(id).stage, "Contact confirmed");
      assert.equal(row.notified, null);
    } else assert.deepEqual(after.notices.get(id), before.notices.get(id));
    if (!changes.includes(id)) {
      assert.deepEqual(row, old);
      continue;
    }
    assert.notDeepEqual(row, old);
    for (const key of ["uuid","status","notified","discovered","regulatory","impact","geography","updates"]) {
      assert.deepEqual(row[key], old[key], id+" "+key);
    }
    assert.deepEqual(row.profile.scale,old.profile.scale);
    assert.deepEqual(row.profile,derive(row,row.profile.facts));
    assert.deepEqual(row.revisions.slice(0,old.revisions.length),old.revisions);
    if (id !== "SG-2013") {
      assert.equal(row.occurred, null);
      assert.equal(row.disclosed, null);
      assert.equal(row.sources[0].role, "Official finding");
    }
  }
  const ikea = after.records.get("SG-2013");
  assert.equal(ikea.disclosed,"2019-08-04");
  assert.equal(ikea.occurred,"2019-08-01");
  assert.equal(ikea.impact.unit,"email addresses");
  assert.equal(ikea.impact.value,410);
  assert.equal(ikea.profile.scale.people,null);
  assert.equal(ikea.sources.filter(s=>s.published==="2019-08-04").length,2);
  const grace=after.records.get("SG-1286");
  assert(grace.information.includes("Health context"));
  assert(grace.information.includes("Bank details"));
  assert.equal(grace.profile.exposure,"Access or sharing");
  assert.match(grace.summary,/Staff files also/);
  const xstar=after.records.get("SG-1283");
  assert.equal(xstar.profile.exposure,"Copied or taken");
  assert.equal(xstar.profile.severity,"Very high");
  assert(xstar.information.includes("Vehicle data"));
  const ripple=after.records.get("SG-3093");
  assert.equal(ripple.impact.qualifier,"over");
  assert.equal(ripple.impact.value,900);
  assert.deepEqual(ripple.figures.map(f=>f.value),[1114,876,836]);
  assert(ripple.figures.every(f=>f.scope==="Unknown" && f.unit.endsWith("entries")));
  assert(ripple.information.includes("Contact details"));
  const everlast=after.records.get("SG-5130");
  assert.deepEqual(everlast.figures.map(f=>f.value),[141,239,4]);
  assert.equal(everlast.profile.scale.people,384);
  assert.equal(everlast.profile.exposure,"Loss of access");
  assert.equal(everlast.profile.severity,"Unassessed");
  assert.match(after.records.get("SG-3395").summary,/gender/);
  assert.equal(after.records.get("SG-3395").profile.exposure,"Loss of access");
});

test("December 20 separates IKEA reviews from the earlier mailing and counts SLF's distinct people once", () => {
  const archive = (version) => {
    const { files } = unpack("data/editions/" + version + ".json.gz");
    const rows = JSON.parse(files["incidents.json"]).records;
    const notices = JSON.parse(files["notices.json"]);
    return {
      rows: new Map(rows.map((row) => [row.id, row])),
      notices: new Map(notices.map((row) => [row.id, row.review])),
    };
  };
  const before = archive("2026-12-19.9");
  const after = archive("2026-12-20.1");
  assert.equal(after.rows.size, before.rows.size + 1);
  for (const [id, row] of before.rows) {
    if (id !== "SG-3118") assert.deepEqual(after.rows.get(id), row);
    assert.deepEqual(after.notices.get(id), before.notices.get(id));
  }
  const ikea = after.rows.get("SG-0055");
  assert.equal(ikea.organisation, "IKEA Singapore");
  assert.equal(ikea.disclosed, "2026-12-20T13:50:08+08:00");
  assert.equal(ikea.discovered, "2026-12-14");
  assert.equal(ikea.occurred, null);
  assert.equal(ikea.impact, null);
  assert.equal(ikea.notified, null);
  assert.equal(after.notices.get(ikea.id).stage, "Contact confirmed");
  assert.equal(ikea.profile.exposure, "Copied or taken");
  assert.equal(ikea.profile.facts.suppliers[0].provider, "Yotpo");
  assert.equal(after.rows.get("SG-2013").impact.value, 410);
  assert.equal(new Set(ikea.sources.map((s) => new URL(s.url).hostname)).size, 3);
  const agency = after.rows.get("SG-3118");
  assert.equal(agency.occurred, "2018-04-08");
  assert.equal(agency.discovered, "2018-04-08");
  assert.equal(agency.disclosed, null);
  assert.equal(agency.regulatory.published, "2018-12-13");
  assert.deepEqual(agency.impact, {
    value: 9, unit: "people", qualifier: "at least", scope: "Unknown",
  });
  assert.equal(agency.profile.scale.people, null);
  assert.equal(agency.profile.scale.basis, "Lower bound only");
  for (const row of [ikea, agency]) {
    assert.deepEqual(row.profile, derive(row, row.profile.facts));
    for (const url of Object.values(row.citations))
      assert(row.sources.some((s) => s.url === url && s.published));
  }
});

test("December 20 historical review separates public access, downloads and notification dates", () => {
  const read = (version) => {
    const { files } = unpack("data/editions/" + version + ".json.gz");
    return {
      rows: new Map(JSON.parse(files["incidents.json"]).records.map((r) => [r.id, r])),
      notices: new Map(JSON.parse(files["notices.json"]).map((n) => [n.id, n.review])),
    };
  };
  const before = read("2026-12-20.1");
  const after = read("2026-12-20.2");
  assert.equal(after.rows.size, 413);
  assert.equal(before.rows.size, after.rows.size);
  const changed = new Set(["SG-1296", "SG-5109", "SG-3237", "SG-5162", "SG-3204"]);
  for (const [id, previous] of before.rows) {
    const row = after.rows.get(id);
    if (id !== "SG-1296")
      assert.deepEqual(after.notices.get(id), before.notices.get(id));
    if (!changed.has(id)) {
      assert.deepEqual(row, previous);
      continue;
    }
    assert.notDeepEqual(row, previous);
    assert.deepEqual(row.impact, previous.impact);
    assert.equal(row.disclosed, previous.disclosed);
    assert.equal(row.regulatory.published, previous.regulatory.published);
    assert.deepEqual(row.profile, derive(row, row.profile.facts));
    for (const url of Object.values(row.citations))
      assert(row.sources.some((s) => s.url === url && s.published));
  }
  const algas = after.rows.get("SG-1296");
  assert.equal(algas.profile.exposure, "Copied or taken");
  assert(algas.information.includes("Bank details"));
  assert.equal(after.notices.get(algas.id).stage, "Contact confirmed");
  assert.equal(algas.notified, null);
  const metro = after.rows.get("SG-5109");
  assert(metro.sources.some((s) => s.publisher === "The Straits Times" &&
    s.published === "2016-04-21"));
  const income = after.rows.get("SG-3237");
  assert.equal(income.occurred, "2017-06-05");
  assert.equal(income.regulatory.notified_pdpc, "2017-06-30");
  assert.equal(income.notified, null);
  assert.equal(income.impact.value, 214);
  const payroll = after.rows.get("SG-5162");
  assert.equal(payroll.profile.exposure, "Publicly disclosed");
  assert.equal(payroll.impact.value, 308);
  assert.match(payroll.geography.population_group, /employees and dependants/);
  const reports = after.rows.get("SG-3204");
  assert.equal(reports.profile.exposure, "Copied or taken");
  assert.equal(reports.impact.qualifier, "about");
  assert.equal(reports.impact.value, 240);
  assert.equal(reports.discovered, null);
});

test("December 20 historical update separates exposure windows, encrypted files and backup deletion", () => {
  const records = (version) => {
    const { files } = unpack("data/editions/" + version + ".json.gz");
    return new Map(JSON.parse(files["incidents.json"]).records.map((r) => [r.id, r]));
  };
  const previous = records("2026-12-20.2");
  const current = records("2026-12-20.4");
  const changed = new Set(["SG-5284", "SG-1301", "SG-5264", "SG-3273", "SG-3380"]);
  assert.equal(previous.size, 413);
  assert.equal(current.size, previous.size);
  for (const [id, old] of previous) {
    const row = current.get(id);
    if (!changed.has(id)) {
      assert.deepEqual(row, old);
      continue;
    }
    assert.notDeepEqual(row, old);
    assert.deepEqual(row.impact, old.impact);
    assert.equal(row.disclosed, old.disclosed);
    assert.deepEqual(row.regulatory, old.regulatory);
    assert.deepEqual(row.profile, derive(row, row.profile.facts));
    for (const url of Object.values(row.citations))
      assert(row.sources.some((s) => s.url === url && s.published));
  }
  const staff = current.get("SG-5284");
  assert.equal(staff.occurred, null);
  assert.equal(staff.discovered, null);
  assert.equal(staff.impact.value, 405);
  assert.equal(staff.profile.exposure, "Publicly disclosed");
  const encrypted = current.get("SG-1301");
  assert.equal(encrypted.profile.exposure, "Loss of access");
  assert(encrypted.information.includes("Bank details"));
  assert.equal(encrypted.impact.qualifier, "about");
  assert.equal(encrypted.impact.scope, "Unknown");
  assert.equal(encrypted.figures[0].value, 201);
  assert.match(encrypted.summary, /fewer than 100 customers/);
  const alumni = current.get("SG-5264");
  assert.equal(alumni.occurred, "2017-02-28");
  assert.equal(alumni.discovered, "2017-06-12");
  assert.equal(alumni.regulatory.notified_pdpc, null);
  assert.equal(alumni.profile.exposure, "Possible exposure");
  assert(alumni.information.includes("Education"));
  const orders = current.get("SG-3273");
  assert.equal(orders.impact.value, 178);
  assert.match(orders.profile.facts.scope_note.label, /transaction IDs/);
  const backup = current.get("SG-3380");
  assert.deepEqual(backup.figures.map((g) => g.value), [58, 89, 8]);
  assert.equal(backup.impact.value, 155);
  assert.deepEqual(backup.assessment.attributes, ["Confidentiality", "Availability"]);
  assert.equal(backup.profile.exposure, "Access or sharing");
  assert.match(backup.profile.facts.scope_note.label, /last four characters/);
});

test("December 20 fifth edition distinguishes children, posts, salary entries and separate employers", () => {
  const read = (version) => {
    const { files } = unpack("data/editions/" + version + ".json.gz");
    return new Map(JSON.parse(files["incidents.json"]).records.map((r) => [r.id, r]));
  };
  const before = read("2026-12-20.4");
  const after = read("2026-12-20.5");
  const reviewed = new Set([
    "SG-1288", "SG-3076", "SG-3098", "SG-3115",
    "SG-3549", "SG-5145", "SG-5146", "SG-5293",
  ]);
  assert.equal(before.size, 413);
  assert.equal(after.size, before.size);
  for (const [id, old] of before) {
    const record = after.get(id);
    if (!reviewed.has(id)) {
      assert.deepEqual(record, old);
      continue;
    }
    assert.notDeepEqual(record, old);
    if (id !== "SG-3076") assert.deepEqual(record.impact, old.impact);
    assert.equal(record.disclosed, old.disclosed);
    assert.deepEqual(record.regulatory, old.regulatory);
    assert.deepEqual(record.profile, derive(record, record.profile.facts));
    for (const url of Object.values(record.citations))
      assert(record.sources.some((s) => s.url === url && s.published));
  }
  const studio = after.get("SG-1288");
  assert.equal(studio.category, "Ransomware");
  assert.equal(studio.profile.exposure, "Possible exposure");
  assert.equal(studio.figures[0].value, 2);
  assert.equal(studio.impact.value, 252);
  const school = after.get("SG-3076");
  assert.equal(school.occurred, "2016-04-24");
  assert.equal(school.disclosed, null);
  assert.deepEqual(school.impact, {
    value: 3, unit: "people", qualifier: "at least", scope: "Unknown",
  });
  assert.equal(school.profile.scale.people, null);
  assert.equal(school.profile.scale.basis, "Lower bound only");
  const warranty = after.get("SG-3098");
  assert(warranty.related.includes("DiCAPac"));
  assert(warranty.information.includes("Addresses"));
  assert.equal(warranty.impact.value, 190);
  const event = after.get("SG-3115");
  assert.equal(event.impact.value, 214);
  assert(event.sources.some((s) => s.publisher === "The Straits Times" &&
    s.published === "2016-04-21"));
  const jobs = after.get("SG-3549");
  assert.equal(jobs.impact.value, 101);
  assert.deepEqual(jobs.figures.map((f) => f.value), [24, 77]);
  assert(jobs.figures.every((f) => f.unit === "salary entries"));
  assert.equal(jobs.assessment.asset, "Email");
  assert.equal(after.get("SG-5145").impact.value, 152);
  assert.match(after.get("SG-5146").profile.facts.scope_note.label, /marital status/);
  const belden = after.get("SG-5293");
  assert.equal(belden.impact, null);
  assert.equal(belden.assessment.action, "Malware");
  assert.deepEqual(belden.figures.map((f) => f.value), [126, 63]);
  assert.match(belden.figures[1].label, /employees/);
  assert.doesNotMatch(belden.figures[1].label, /suppliers|contacts/);
});

test("December 20 sixth edition distinguishes access, notification and document counts", () => {
  const read = (version) => {
    const { files } = unpack("data/editions/" + version + ".json.gz");
    return new Map(JSON.parse(files["incidents.json"]).records.map((r) => [r.id, r]));
  };
  const before = read("2026-12-20.5");
  const after = read("2026-12-20.6");
  const revised = new Set([
    "SG-0011", "SG-1287", "SG-3083", "SG-3124", "SG-3217", "SG-3406", "SG-5116",
  ]);
  assert.equal(after.size, before.size);
  for (const [id, old] of before) {
    const r = after.get(id);
    if (!revised.has(id)) {
      assert.deepEqual(r, old);
      continue;
    }
    assert.notDeepEqual(r, old);
    assert.equal(r.impact?.value, old.impact?.value);
    assert.equal(r.impact?.qualifier, old.impact?.qualifier);
    assert.equal(r.disclosed, old.disclosed);
    assert.equal(r.status, old.status);
    assert.deepEqual(r.regulatory, old.regulatory);
    assert.deepEqual(r.profile, derive(r, r.profile.facts));
    for (const url of Object.values(r.citations))
      assert(r.sources.some((s) => s.url === url && s.published));
  }
  const youth = after.get("SG-0011");
  assert.equal(youth.profile.scale.people, null);
  assert.equal(youth.discovered, "2026-10-19");
  assert.match(youth.citations.discovered, /ymca\.org\.sg\/.*\.pdf$/);
  const delugs = after.get("SG-1287");
  assert.equal(delugs.profile.scale.people, null);
  assert.equal(delugs.notified, null);
  assert(delugs.information.includes("Email addresses"));
  const insurance = after.get("SG-3083");
  assert.equal(insurance.impact, null);
  assert.equal(insurance.profile.scale.people, null);
  assert.deepEqual(insurance.figures.map((f) => [f.value, f.unit]), [[11, "renewal notices"]]);
  assert.match(insurance.summary, /25 to 125/);
  const camp = after.get("SG-3124");
  assert.equal(camp.occurred, null);
  assert.equal(camp.profile.scale.people, 143);
  assert.equal(camp.profile.scale.qualifier, "about");
  assert.equal(camp.profile.exposure, "Publicly disclosed");
  assert.match(camp.profile.facts.scope_note.label, /Anyone with the link/);
  const trial = after.get("SG-3217");
  assert.equal(trial.impact.scope, "Singapore service");
  assert.equal(trial.occurred, null);
  assert.equal(trial.profile.scale.people, 3);
  const firm = after.get("SG-3406");
  assert.equal(firm.profile.facts.uncertain, true);
  assert.equal(firm.profile.severity, "Unassessed");
  assert.match(firm.summary, /no downloads/);
  const archive = JSON.parse(gunzipSync(
    readFileSync("data/assessment-editions/2026-12-20.6.json.gz"),
  ));
  const { groups } = JSON.parse(archive.exports["harm.json"]);
  const ratings = (id) => groups.filter((g) => g.incident_id === id);
  const attachments = ratings(firm.id).filter((g) => /attachment|financial/i.test(g.group));
  assert(attachments.length > 0);
  assert(attachments.every((g) => g.score === null && g.missing_reason));
  assert(ratings(camp.id).some((g) => g.score !== null));
  for (const r of [delugs, youth]) {
    const groupsForCase = ratings(r.id);
    assert(groupsForCase.length > 0);
    assert(groupsForCase.every((g) => g.score === null && g.missing_reason));
  }
  const players = after.get("SG-5116");
  assert.equal(players.occurred, "2016-11-17");
  assert.equal(players.disclosed, null);
  assert.equal(players.profile.scale.people, null);
  assert.equal(players.profile.exposure, "Publicly disclosed");
});

test("December 20 seventh edition distinguishes people, bookings and incident dates", () => {
  const read = (version) => {
    const { files } = unpack("data/editions/" + version + ".json.gz");
    return new Map(JSON.parse(files["incidents.json"]).records.map((r) => [r.id, r]));
  };
  const before = read("2026-12-20.6");
  const after = read("2026-12-20.7");
  const revised = new Set([
    "SG-0015", "SG-2006", "SG-3199", "SG-3313",
    "SG-5092", "SG-5094", "SG-5196", "SG-5295",
  ]);
  assert.equal(after.size, before.size);
  for (const [id, old] of before) {
    const r = after.get(id);
    if (!revised.has(id)) {
      assert.deepEqual(r, old);
      continue;
    }
    assert.notDeepEqual(r, old);
    for (const field of ["uuid", "impact", "status", "disclosed", "notified", "discovered", "regulatory"])
      assert.deepEqual(r[field], old[field], id + " " + field);
    assert.deepEqual(r.profile, derive(r, r.profile.facts));
    for (const url of Object.values(r.citations))
      assert(r.sources.some((s) => s.url === url && s.published));
  }
  const meals = after.get("SG-0015");
  assert.equal(meals.profile.facts.suppliers[0].provider, "Serial Multivision");
  assert.equal(meals.profile.scale.people, null);
  assert.equal(meals.figures[0].unit, "schools");
  assert.match(meals.summary, /parents’ and guardians’ email addresses/);
  assert(meals.sources.some((s) => s.role === "Issuer filing" && s.published === "2026-11-11"));
  const riders = after.get("SG-2006");
  assert.equal(riders.profile.exposure, "Publicly disclosed");
  assert.equal(riders.profile.scale.people, null);
  assert.equal(after.get("SG-3199").assessment.action, "Error");
  const files = after.get("SG-3313");
  assert(files.assessment.attributes.includes("Confidentiality"));
  assert(files.assessment.attributes.includes("Availability"));
  assert.equal(files.profile.facts.uncertain, true);
  assert.equal(files.profile.severity, "Unassessed");
  const coaches = after.get("SG-5092");
  assert.equal(coaches.occurred, "2016-10-16");
  assert.equal(coaches.disclosed, null);
  assert.match(coaches.title, /Swimming coaches/);
  assert.equal(coaches.profile.exposure, "Copied or taken");
  const flights = after.get("SG-5094");
  assert.equal(flights.profile.scale.people, 72);
  assert.deepEqual(flights.figures.map((f) => [f.value, f.unit]), [[45, "booking records"]]);
  const email = after.get("SG-5196");
  assert.equal(email.occurred, "2016-09-30");
  assert.equal(email.disclosed, null);
  assert.equal(email.profile.scale.people, 96);
  assert.equal(email.figures[0].value, 2);
  assert.match(email.figures[0].label, /Among the 96/);
  const orders = after.get("SG-5295");
  assert.equal(orders.assessment.actor, "Partner");
  assert.equal(orders.assessment.action, "Misuse");
  assert.equal(orders.profile.scale.people, 23928);
});

test("December 20 seventh edition reviews different exposures within the same case", () => {
  const archive = JSON.parse(gunzipSync(
    readFileSync("data/assessment-editions/2026-12-20.7.json.gz"),
  ));
  const { groups } = JSON.parse(archive.exports["harm.json"]);
  const forCase = (id) => groups.filter((g) => g.incident_id === id);
  const meals = forCase("SG-0015");
  assert(meals.some((g) => /parents|guardians/i.test(g.group) && /email/i.test(g.group)));
  assert(meals.some((g) => /allergy/i.test(g.group)));
  const encrypted = forCase("SG-3313");
  assert(encrypted.length > 0);
  assert(encrypted.every((g) => g.score === null && g.missing_reason));
  const email = forCase("SG-5196");
  assert(email.some((g) => /questionnaires/i.test(g.group) && g.score === null));
  assert(email.some((g) => /email addresses/i.test(g.group) && g.score !== null));
});

test("December 20 eighth edition separates regulator notice, recipients and affected groups", () => {
  const read = (version) => {
    const { files } = unpack("data/editions/" + version + ".json.gz");
    return new Map(JSON.parse(files["incidents.json"]).records.map((r) => [r.id, r]));
  };
  const before = read("2026-12-20.7");
  const after = read("2026-12-20.8");
  const revised = new Set(["SG-3075", "SG-3267", "SG-4158", "SG-5080", "SG-5281"]);
  assert.equal(after.size, before.size);
  for (const [id, old] of before) {
    const r = after.get(id);
    if (!revised.has(id)) {
      assert.deepEqual(r, old);
      continue;
    }
    assert.notDeepEqual(r, old);
    for (const k of ["uuid", "impact", "occurred", "discovered", "disclosed", "notified", "status"])
      assert.deepEqual(r[k], old[k], id + " " + k);
    assert.deepEqual(r.regulatory, id === "SG-5080"
      ? { ...old.regulatory, notified_pdpc: "2017-07-22" }
      : old.regulatory);
    assert.deepEqual(r.profile, derive(r, r.profile.facts));
    assert.equal(r.profile.scale.people, old.impact.value);
  }
  const tour = after.get("SG-3075");
  assert.equal(tour.profile.scale.people, 37);
  assert.equal(tour.occurred, null);
  assert.match(tour.geography.basis, /including the four/);
  assert(tour.sources.some((s) => s.publisher === "The Business Times" && s.published === "2016-04-21"));
  const course = after.get("SG-3267");
  assert.match(course.summary, /sponsorship/);
  assert.equal(course.disclosed, null);
  const reminder = after.get("SG-4158");
  assert.equal(reminder.profile.scale.people, 54);
  assert.equal(reminder.regulatory.penalty_sgd, null);
  assert.equal(after.get("SG-3158").profile.scale.people, 13);
  assert.equal(after.get("SG-3158").regulatory.penalty_sgd, 7000);
  const volunteers = after.get("SG-5080");
  assert.equal(volunteers.occurred, "2017-07-20");
  assert.equal(volunteers.disclosed, null);
  assert.equal(volunteers.notified, null);
  assert.match(volunteers.summary, /Cc field/);
  const tutors = after.get("SG-5281");
  assert.equal(tutors.profile.scale.people, 50);
  assert.equal(tutors.profile.exposure, "Publicly disclosed");
  assert.match(tutors.summary, /NRIC numbers, schools and grades/);
});

test("Volunteer letters and the visible recipient list cite the same decision", () => {
  const { exports } = JSON.parse(gunzipSync(
    readFileSync("data/assessment-editions/2026-12-20.8.json.gz"),
  ));
  const rows = JSON.parse(exports["harm.json"]).groups.filter((g) => g.incident_id === "SG-5080");
  assert.equal(rows.length, 2);
  assert(rows.some((g) => /identity numbers/.test(g.group)));
  assert(rows.some((g) => /email addresses/.test(g.group)));
  assert.deepEqual(rows[0].sources, rows[1].sources);
  assert.match(rows[0].sources[0], /pdpc\.gov\.sg\/.*habitat-for-humanity-singapore$/);
});

test("December 20 ninth edition keeps recipients and records separate from affected people", () => {
  const snapshot = (version) => {
    const { files } = unpack("data/editions/" + version + ".json.gz");
    return new Map(JSON.parse(files["incidents.json"]).records.map((r) => [r.id, r]));
  };
  const before = snapshot("2026-12-20.8");
  const after = snapshot("2026-12-20.9");
  const revised = new Set(["SG-0023", "SG-3084", "SG-3219", "SG-3249", "SG-3332", "SG-5091", "SG-5319"]);
  assert.equal(after.size, before.size);
  for (const [id, old] of before) {
    const r = after.get(id);
    if (!revised.has(id)) {
      assert.deepEqual(r, old);
      continue;
    }
    assert.notDeepEqual(r, old);
    for (const k of ["uuid", "impact", "regulatory", "discovered", "disclosed", "notified", "status"])
      assert.deepEqual(r[k], old[k], id + " " + k);
    assert.equal(r.occurred, id === "SG-3219" ? "2017-08-10" : old.occurred);
    assert.deepEqual(r.profile, derive(r, r.profile.facts));
    assert.equal(r.profile.scale.people, old.impact?.value ?? null);
  }
  const simba = after.get("SG-0023");
  assert(simba.information.includes("Email addresses"));
  assert(simba.sources.some((s) => s.publisher === "The Straits Times" && s.published === "2026-09-27"));
  assert(after.get("SG-3084").information.includes("Travel"));
  for (const [id, people, recipients] of [["SG-3219", 28, 49], ["SG-3249", 43, 29]]) {
    const record = after.get(id);
    assert.equal(record.impact.value, people);
    assert.equal(record.figures.find((f) => f.unit === "recipients").value, recipients);
  }
  const itma = after.get("SG-3219");
  assert.equal(itma.citations.occurred, itma.regulatory.publication_url);
  assert.equal(itma.disclosed, null);
  const delivery = after.get("SG-3332");
  assert.equal(delivery.figures.find((f) => f.unit === "images").value, 6287);
  assert.equal(delivery.impact.value, 6337);
  const listing = after.get("SG-5091");
  assert.equal(listing.occurred, null);
  assert(listing.updates.some((u) => u.date === "2018-05-24" && /offline/.test(u.text)));
  const staff = after.get("SG-5319");
  assert.equal(staff.figures[0].value, 7);
  assert.equal(staff.impact.qualifier, "about");
  assert.deepEqual(staff.assessment.attributes, ["Availability"]);
});

test("Delivery records have their own assessment and unknown access stays unscored", () => {
  const { exports } = JSON.parse(gunzipSync(
    readFileSync("data/assessment-editions/2026-12-20.9.json.gz"),
  ));
  const { groups } = JSON.parse(exports["harm.json"]);
  const delivery = groups.filter((g) => g.incident_id === "SG-3332");
  assert.equal(delivery.length, 2);
  const parcels = delivery.find((g) => /Parcel recipients/.test(g.group));
  const staff = delivery.find((g) => /Directors and employees/.test(g.group));
  assert(parcels.score > 0 && staff.score > parcels.score);
  assert.deepEqual(parcels.sources, staff.sources);
  for (const id of ["SG-3084", "SG-5319"]) {
    const rows = groups.filter((g) => g.incident_id === id);
    assert(rows.length > 0);
    assert(rows.every((g) => g.score === null && g.missing_reason));
  }
});

test("December 20 tenth edition preserves headcounts and corrects the workers’ location", () => {
  const snapshot = (version) => {
    const { files } = unpack("data/editions/" + version + ".json.gz");
    return new Map(JSON.parse(files["incidents.json"]).records.map((r) => [r.id, r]));
  };
  const before = snapshot("2026-12-20.9");
  const after = snapshot("2026-12-20.10");
  const revised = new Set(["SG-3099", "SG-3102", "SG-3107", "SG-3355", "SG-5285", "SG-5297"]);
  assert.equal(after.size, before.size);
  for (const [id, old] of before) {
    const r = after.get(id);
    if (!revised.has(id)) {
      assert.deepEqual(r, old);
      continue;
    }
    assert.notDeepEqual(r, old);
    for (const k of ["uuid", "regulatory", "discovered", "disclosed", "notified", "status"])
      assert.deepEqual(r[k], old[k], id + " " + k);
    assert.deepEqual(r.impact, id === "SG-5297"
      ? { ...old.impact, scope: "Singapore-specific" }
      : old.impact);
    assert.equal(r.occurred, id === "SG-3107" ? "2018-01-30" : old.occurred);
    assert.deepEqual(r.profile, derive(r, r.profile.facts));
    assert.equal(r.profile.scale.people, old.impact.value);
    assert.equal(r.geography.population_scope, footprint(r).population_scope);
  }
  const workers = after.get("SG-5297");
  assert.equal(workers.profile.scale.people, 33);
  assert.equal(workers.geography.population_scope, "Singapore-specific");
  assert.equal(workers.figures[0].unit, "SIM cards");
  assert.equal(workers.figures[0].value, 44);
  assert.equal(workers.figures[0].scope, "Singapore service");
  const files = after.get("SG-3355");
  assert.equal(files.geography.population_scope, "Unknown");
  assert.equal(files.figures[0].unit, "scans");
  assert.equal(files.figures[0].value, 2);
  assert.match(files.summary, /service providers/);
  const hamper = after.get("SG-3102");
  assert.equal(hamper.impact.qualifier, "about");
  assert.equal(hamper.figures[0].value, 1);
  assert(hamper.information.includes("Identity documents"));
  assert.match(after.get("SG-3099").geography.population_group, /appeals/);
  const shop = after.get("SG-3107");
  assert.equal(shop.citations.occurred, shop.regulatory.publication_url);
  assert.equal(shop.disclosed, null);
  assert(shop.updates.some((u) => u.date === "2018-02-01"));
  const staff = after.get("SG-5285");
  assert.deepEqual(staff.assessment.attributes, ["Availability"]);
  assert.match(staff.summary, /recovered most/);
});

test("The hamper and shopping assessments distinguish different exposures", () => {
  const { exports } = JSON.parse(gunzipSync(
    readFileSync("data/assessment-editions/2026-12-20.10.json.gz"),
  ));
  const { groups } = JSON.parse(exports["harm.json"]);
  const hamper = groups.filter((g) => g.incident_id === "SG-3102");
  assert.equal(hamper.length, 2);
  assert(hamper.find((g) => /NRIC/.test(g.group)).score >
    hamper.find((g) => !/NRIC/.test(g.group)).score);
  assert.deepEqual(hamper[0].sources, hamper[1].sources);
  const shop = groups.filter((g) => g.incident_id === "SG-3107");
  assert.equal(shop.length, 2);
  assert(shop.some((g) => g.score > 0));
  assert(shop.some((g) => g.score === null && g.missing_reason));
  for (const id of ["SG-5285", "SG-5297"]) {
    const record = groups.find((g) => g.incident_id === id);
    assert.equal(record.score, null);
    assert(record.missing_reason);
  }
});

test("Platinum Yoga’s two disclosures give a lower bound and preserve the earlier edition", () => {
  const snapshot = (version) => {
    const { files } = unpack("data/editions/" + version + ".json.gz");
    return new Map(JSON.parse(files["incidents.json"]).records.map((r) => [r.id, r]));
  };
  const before = snapshot("2026-12-20.10");
  const after = snapshot("2026-12-20.11");
  const revised = new Set(["SG-3076", "SG-3083", "SG-3118", "SG-3172", "SG-3372", "SG-5246"]);
  assert.equal(after.size, before.size);
  for (const [id, old] of before) {
    const r = after.get(id);
    if (!revised.has(id)) {
      assert.deepEqual(r, old);
      continue;
    }
    assert.notDeepEqual(r, old);
    for (const k of ["uuid", "regulatory", "occurred", "discovered", "disclosed", "notified", "status"])
      assert.deepEqual(r[k], old[k], id + " " + k);
    if (id !== "SG-3372") assert.deepEqual(r.impact, old.impact);
    assert.deepEqual(r.profile, derive(r, r.profile.facts));
    assert.equal(r.geography.population_scope, footprint(r).population_scope);
  }
  const yoga = after.get("SG-3372");
  assert.equal(before.get(yoga.id).impact.value, 25);
  assert.deepEqual(yoga.impact, { value: 58, unit: "people", qualifier: "at least", scope: "Unknown" });
  assert.equal(yoga.profile.scale.people, null);
  assert.equal(yoga.figures.length, 2);
  assert.equal(yoga.figures.find((f) => /email/.test(f.label)).value, 58);
  assert.equal(yoga.figures.find((f) => /photos/.test(f.label)).value, 25);
  assert(yoga.figures.every((f) => f.qualifier === "exact" && f.source === yoga.citations.impact));
  assert.equal(after.get("SG-3083").updates[0].date, "2017-06-01");
  assert.equal(after.get("SG-3118").assessment.actor, "Internal");
  assert.equal(after.get("SG-3118").updates[0].date, "2018-04-24");
  assert.match(after.get("SG-3076").profile.facts.scope_note.label, /overlap/);
  assert.match(after.get("SG-3172").profile.facts.scope_note.label, /separately/);
  assert.deepEqual(after.get("SG-5246").assessment.attributes, ["Availability"]);
  assert.match(after.get("SG-5246").profile.facts.scope_note.label, /redacted bank/);
});

test("The two Platinum Yoga exposures have separate assessments and one original source", () => {
  const { exports } = JSON.parse(gunzipSync(
    readFileSync("data/assessment-editions/2026-12-20.11.json.gz"),
  ));
  const { groups } = JSON.parse(exports["harm.json"]);
  const yoga = groups.filter((g) => g.incident_id === "SG-3372");
  assert.equal(yoga.length, 2);
  const photos = yoga.find((g) => /photos/.test(g.group));
  const emails = yoga.find((g) => /email addresses/.test(g.group));
  assert(photos.score > 0 && emails.score > 0);
  assert.notEqual(photos, emails);
  assert.equal(photos.sources.length, 1);
  assert.deepEqual(photos.sources, emails.sources);
  const backup = groups.filter((g) => g.incident_id === "SG-5246");
  assert.equal(backup.length, 2);
  assert(backup.every((g) => g.score === null && g.missing_reason));
});

test("22 December separates Chan Brothers’ notices and preserves nine existing cases", () => {
  const snapshot = (version) => {
    const { files } = unpack("data/editions/" + version + ".json.gz");
    return new Map(JSON.parse(files["incidents.json"]).records.map((r) => [r.id, r]));
  };
  const before = snapshot("2026-12-20.11");
  const after = snapshot("2026-12-22.1");
  const changed = new Set(["SG-0033", "SG-0036", "SG-0038", "SG-0042", "SG-0046", "SG-3085", "SG-3139", "SG-3253", "SG-5235"]);
  assert.equal(after.size, before.size);
  for (const [id, old] of before) {
    const r = after.get(id);
    if (!changed.has(id)) {
      assert.deepEqual(r, old);
      continue;
    }
    assert.notDeepEqual(r, old);
    for (const key of ["uuid", "impact", "status", "regulatory", "occurred", "discovered", "notified", "disclosed"])
      assert.deepEqual(r[key], old[key], id + " " + key);
    assert.deepEqual(r.profile, derive(r, r.profile.facts));
    assert.equal(r.geography.population_scope, footprint(r).population_scope);
    assert.deepEqual(r.sources.slice(0, old.sources.length).map((s) => s.url), old.sources.map((s) => s.url));
  }
  const chan = after.get("SG-0046");
  assert.deepEqual([chan.discovered, ...chan.updates.map((u) => u.date), chan.notified, chan.disclosed.slice(0, 10)],
    ["2026-12-10", "2026-12-11", "2026-12-14", "2026-12-15", "2026-12-16"]);
  assert.equal(chan.sources.at(-1).published, "2026-12-22");
  assert(chan.updates.every((u) => u.source === chan.sources.at(-1).url));
  const school = after.get("SG-0036");
  assert.equal(school.impact.value, 761);
  assert.equal(school.impact.qualifier, "about");
  assert.deepEqual(school.figures.map((f) => f.value), [46, 7]);
  assert(school.figures.every((f) => f.scope === "Singapore service" && f.unit === "applicants"));
  assert.deepEqual(school.assessment.attributes, ["Availability"]);
  assert.match(school.profile.facts.scope_note.label, /overlap/);
  const hr = after.get("SG-0042");
  assert.deepEqual(hr.figures.map((f) => f.value), [95000, 18125, 6640]);
  assert.match(hr.profile.facts.scope_note.label, /24,765/);
  assert.equal(hr.impact, null);
  const owners = after.get("SG-0038");
  assert.equal(owners.updates[0].date, "2025-04-22");
  assert(owners.information.includes("Email addresses"));
  assert.equal(after.get("SG-3139").assessment.actor, "Internal");
  assert.equal(after.get("SG-3139").profile.exposure, "Publicly disclosed");
  assert.equal(after.get("SG-5235").impact.value, 6);
});

test("UOB Kay Hian revises its estimate without creating a second incident", () => {
  const snapshot = (version) => {
    const { files } = unpack("data/editions/" + version + ".json.gz");
    return new Map(JSON.parse(files["incidents.json"]).records.map((r) => [r.id, r]));
  };
  const before = snapshot("2026-12-22.1");
  const after = snapshot("2026-12-22.2");
  const changed = new Set(["SG-0009", "SG-0043", "SG-0044", "SG-3073", "SG-3086", "SG-3090", "SG-3263", "SG-5272"]);
  assert.equal(before.size, after.size);
  for (const [id, old] of before) {
    const r = after.get(id);
    if (!changed.has(id)) {
      assert.deepEqual(r, old);
      continue;
    }
    assert.notDeepEqual(r, old);
    for (const field of ["uuid", "occurred", "disclosed", "discovered", "notified", "regulatory", "status"])
      assert.deepEqual(r[field], old[field], id + " " + field);
    if (id !== "SG-0009") assert.deepEqual(r.impact, old.impact);
    assert.deepEqual(r.profile, derive(r, r.profile.facts));
    assert.equal(r.geography.population_scope, footprint(r).population_scope);
    assert.deepEqual(r.sources.slice(0, old.sources.length).map((s) => s.url), old.sources.map((s) => s.url));
  }
  const broker = after.get("SG-0009");
  assert.equal(before.get(broker.id).impact.value, 85000);
  assert.deepEqual(broker.impact, { value: 95000, unit: "people", qualifier: "possibly about", scope: "Unknown" });
  assert.equal(broker.profile.scale.people, null);
  assert.equal(broker.disclosed.slice(0, 10), "2026-12-03");
  assert.equal(broker.updates.at(-1).date, "2026-12-22");
  assert.equal(broker.updates.at(-1).source, broker.citations.impact);
  assert.deepEqual(broker.updates.at(-1).reporting, [broker.sources.at(-1).url]);
  assert.deepEqual(broker.figures.map((f) => f.value), [82600, 2400]);
  assert(broker.figures.every((f) => f.label.includes("3 December")));
  assert.equal(after.get("SG-2019").impact.value, 1166);
  for (const id of ["SG-0043", "SG-0044"]) {
    const row = after.get(id);
    assert.match(row.profile.facts.scope_note.label, /698,112/);
    assert.deepEqual(row.figures, before.get(id).figures);
  }
  assert.equal(after.get("SG-3073").updates[0].date, "2014-12-01");
  assert.equal(after.get("SG-3086").updates[0].date, "2016-11-08");
  assert.equal(after.get("SG-3090").updates[0].date, "2016-05-04");
  assert(after.get("SG-3090").information.includes("Addresses"));
  assert.equal(after.get("SG-3263").updates[0].date, "2019-01-31");
  assert.equal(after.get("SG-5272").updates[0].date, "2020-07-21");
  assert.equal(after.get("SG-5272").regulatory.penalty_sgd, 12000);
});

test("April and June Data Hub assessments keep separate groups in the revised edition", () => {
  const { exports } = JSON.parse(gunzipSync(
    readFileSync("data/assessment-editions/2026-12-22.2.json.gz"),
  ));
  const { groups } = JSON.parse(exports["harm.json"]);
  const april = groups.filter((g) => g.incident_id === "SG-0043");
  const june = groups.filter((g) => g.incident_id === "SG-0044");
  assert(april.length && june.length);
  assert(april.every((g) => !/June|skin condition|treatment record/i.test(g.group)));
  assert(june.some((g) => /health|skin|treatment|medical/i.test(g.group)));
  assert([...april, ...june].every((g) => !/698,?112/.test(g.group)));
});

test("Six historical decisions keep complaints, incidents and public dates separate", () => {
  const snapshot = (version) => {
    const { files } = unpack("data/editions/" + version + ".json.gz");
    return new Map(JSON.parse(files["incidents.json"]).records.map((r) => [r.id, r]));
  };
  const before = snapshot("2026-12-22.2");
  const after = snapshot("2026-12-22.3");
  const changed = new Set(["SG-3072", "SG-3074", "SG-3138", "SG-3140", "SG-3548", "SG-5278"]);
  assert.equal(before.size, after.size);
  for (const [id, old] of before) {
    const r = after.get(id);
    if (!changed.has(id)) {
      assert.deepEqual(r, old);
      continue;
    }
    assert.notDeepEqual(r, old);
    for (const field of ["uuid", "disclosed", "discovered", "notified", "regulatory", "status", "impact"])
      assert.deepEqual(r[field], old[field], id + " " + field);
    assert.equal(r.disclosed, null);
    assert.equal(r.occurred, id === "SG-3072" ? "2015-04-07" : old.occurred);
    assert.deepEqual(r.profile, derive(r, r.profile.facts));
    assert.equal(r.geography.population_scope, footprint(r).population_scope);
    assert.equal(r.sources[0].url, old.regulatory.publication_url);
    assert(r.updates.every((u) => u.source === old.regulatory.publication_url));
  }
  const group = after.get("SG-3072");
  assert.equal(group.citations.occurred, group.regulatory.publication_url);
  assert.deepEqual(group.updates.map((u) => u.date), ["2015-04-20", "2015-05-11"]);
  assert.equal(group.impact.value, 1);
  assert.equal(after.get("SG-3140").updates[0].date, "2018-03-08");
  assert.equal(after.get("SG-3548").updates[0].date, "2025-04-03");
  assert.equal(after.get("SG-3548").impact.value, 1);
  assert(after.get("SG-3138").information.includes("Vehicle data"));
  assert.equal(after.get("SG-3138").impact.value, 2);
  const mailing = after.get("SG-5278");
  assert.equal(mailing.impact.unit, "letters");
  assert.equal(mailing.impact.value, 87);
  assert.equal(mailing.profile.scale.people, 1);
  assert.equal(mailing.occurred, null);
});

test("Historical decisions separate complaints, service records and exposure from public dates", () => {
  const snapshot = (version) => {
    const { files } = unpack("data/editions/" + version + ".json.gz");
    return new Map(JSON.parse(files["incidents.json"]).records.map((r) => [r.id, r]));
  };
  const before = snapshot("2026-12-22.3");
  const after = snapshot("2026-12-23.1");
  const changed = new Set(["SG-3097", "SG-3111", "SG-3128", "SG-3137", "SG-5121", "SG-5171", "SG-5243"]);
  assert.equal(before.size + 1, after.size);
  const app = after.get("SG-0056");
  assert.equal(app.organisation, "CapitaStar");
  assert.equal(app.discovered, "2026-12-20");
  assert.equal(app.disclosed, "2026-12-23");
  assert.equal(app.notified, null);
  assert.equal(app.occurred, null);
  assert.equal(app.impact, null);
  assert.equal(app.geography.population_scope, "Undisclosed");
  assert.equal(app.updates[0].date, "2026-12-22");
  assert.deepEqual(app.profile, derive(app, app.profile.facts));
  assert.equal(after.get("SG-3137").profile.exposure, "Publicly disclosed");
  for (const [id, old] of before) {
    const r = after.get(id);
    if (!changed.has(id)) {
      assert.deepEqual(r, old);
      continue;
    }
    assert.notDeepEqual(r, old);
    for (const field of ["uuid", "occurred", "disclosed", "discovered", "notified", "regulatory", "status"])
      assert.deepEqual(r[field], old[field], id + " " + field);
    const impact = id === "SG-5171" ? { ...old.impact, scope: "Singapore service" } : old.impact;
    assert.deepEqual(r.impact, impact);
    assert.deepEqual(r.profile, derive(r, r.profile.facts));
    assert.equal(r.geography.scope, footprint(r).scope);
    assert(r.updates.every((u) => u.source === old.regulatory.publication_url));
  }
  const shariot = after.get("SG-5171");
  assert.equal(shariot.impact.unit, "records");
  assert.equal(shariot.profile.scale.people, null);
  assert.deepEqual(shariot.updates.map((u) => u.date), ["2022-09-24", "2022-10-21"]);
  assert.equal(after.get("SG-5121").profile.exposure, "Possible exposure");
  assert.equal(after.get("SG-5243").impact.value, 652564);
  assert.equal(after.get("SG-3111").updates[0].date, "2017-10-17");
  for (const [id, complaint] of [["SG-3097", "2016-11-07"], ["SG-3128", "2015-09-18"], ["SG-3137", "2018-06-19"]]) {
    assert.equal(after.get(id).updates[0].date, complaint);
    assert.equal(after.get(id).disclosed, null);
  }
});

test("External follow-ups preserve affected groups, notice uncertainty and event IDs", () => {
  const read = (version) => {
    const { files } = unpack("data/editions/" + version + ".json.gz");
    return new Map(JSON.parse(files["incidents.json"]).records.map((r) => [r.id, r]));
  };
  const before = read("2026-12-23.1");
  const after = read("2026-12-24.1");
  const changed = new Set([
    "0019", "0027", "0028", "0029", "1293", "2002", "2004",
    "2005", "2009", "2013", "2018", "2019", "2028", "2030",
    "2031", "2032", "3178", "3225", "3362", "3368", "5294",
  ].map((id) => "SG-" + id));
  assert.equal(after.size, 414);
  for (const [id, old] of before) {
    const r = after.get(id);
    assert.equal(r.uuid, old.uuid);
    if (!changed.has(id)) {
      assert.deepEqual(r, old);
      continue;
    }
    assert(r.sources.some((s) => !old.sources.some((o) => o.url === s.url)), id);
    assert(r.revisions.some((v) => v.edition === "2026-12-24.1"), id);
  }
  const m1 = after.get("SG-2002");
  assert.equal(m1.impact.unit, "customers");
  assert.equal(m1.impact.value, 12);
  assert.equal(m1.profile.scale.people, 12);
  assert.equal(after.get("SG-2005").notified, "2017-09-07");
  assert(after.get("SG-2005").information.includes("Account information"));
  assert.equal(after.get("SG-0029").impact, null);
  const tea = after.get("SG-2028");
  assert.equal(tea.notified, null);
  assert(tea.updates.some((u) => u.date === "2024-06-26"));
  assert.equal(after.get("SG-2013").impact.value, 410);
  assert.equal(after.get("SG-3225").impact.value, 5561);
  assert.equal(after.get("SG-2030").notified, null);
  assert.equal(after.get("SG-0028").disclosed, "2026-06-11");
  assert(after.get("SG-2019").updates.some((u) => u.date === "2026-03-10"));
  assert(after.get("SG-2032").updates.some((u) => u.date === "2014-07-07"));
});

test("Follow-ups preserve listing dates and keep distinct population counts separate", () => {
  const snapshot = (version) => {
    const { files } = unpack("data/editions/" + version + ".json.gz");
    return new Map(JSON.parse(files["incidents.json"]).records.map((r) => [r.id, r]));
  };
  const before = snapshot("2026-12-24.2");
  const after = snapshot("2026-12-24.3");
  assert.equal(before.size, after.size);
  for (const [id, old] of before) {
    const r = after.get(id);
    if (!["SG-0056", "SG-5110", "SG-0031", "SG-0009", "SG-3077"].includes(id)) {
      assert.deepEqual(r, old);
      continue;
    }
    for (const field of ["uuid", "disclosed", "discovered", "notified", "regulatory", "status"])
      assert.deepEqual(r[field], old[field], id + " " + field);
    if (id !== "SG-3077") assert.deepEqual(r.impact, old.impact);
    assert.deepEqual(r.profile, derive(r, r.profile.facts));
  }
  assert.equal(after.get("SG-0031").profile.exposure, "Copied or taken");
  assert.equal(after.get("SG-0031").revisions.find(v=>v.edition==="2026-12-24.3" && v.field==="profile").source, after.get("SG-0031").sources.find(s=>s.publisher==="CNA").url);
  const directory = after.get("SG-3077");
  assert.deepEqual(directory.impact, {value:30, unit:"people", qualifier:"about", scope:"Unknown"});
  assert.equal(directory.citations.impact, directory.regulatory.publication_url);
  assert.equal(directory.profile.scale.people, 30);
  assert.equal(directory.geography.population_scope, "Unknown");
  assert.equal(after.get("SG-0031").updates.at(-1).date, "2026-05-04");
  assert.equal(after.get("SG-0031").impact.value, 147110);
  assert.equal(after.get("SG-0009").sources.at(-1).published, "2026-12-22");
  assert.equal(after.get("SG-0009").impact.value, 95000);
  const post = after.get("SG-5110");
  assert.equal(post.occurred, "2016-01-04");
  assert.equal(post.disclosed, null);
  assert.equal(post.citations.occurred, post.regulatory.publication_url);
  assert.equal(post.profile.exposure, "Publicly disclosed");
  assert.equal(post.sources.at(-1).published, "2016-12-01");
  const app = after.get("SG-0056");
  assert.equal(app.updates.at(-1).date, "2026-12-23");
  assert.equal(app.updates.at(-1).source, app.sources.find(s => s.publisher === "The Straits Times").url);
  assert.equal(app.impact, null);
});

test("Noel Gifts counts affected customers separately from complaints", () => {
  const snapshot = (version) => {
    const { files } = unpack("data/editions/" + version + ".json.gz");
    return new Map(JSON.parse(files["incidents.json"]).records.map((r) => [r.id, r]));
  };
  const before = snapshot("2026-12-24.3");
  const after = snapshot("2026-12-24.4");
  assert.equal(before.size, after.size);
  for (const [id, old] of before) {
    const r = after.get(id);
    if (id !== "SG-3367") {
      assert.deepEqual(r, old);
      continue;
    }
    for (const field of ["uuid", "status", "occurred", "disclosed", "discovered", "notified", "impact", "regulatory", "profile"])
      assert.deepEqual(r[field], old[field], id + " " + field);
    assert.equal(r.impact.value, 200000);
    assert.equal(r.impact.qualifier, "about");
    assert.equal(r.impact.scope, "Unknown");
    const report = r.sources.find((s) => s.url.endsWith("FileID=863010"));
    assert.equal(report.published, "2025-10-06");
    assert.equal(r.updates.at(-1).date, report.published);
    assert.equal(r.updates.at(-1).source, report.url);
    assert.equal(r.disclosed, "2025-02-12");
    assert.equal(r.geography.comparisons.at(-1).source, report.url);
  }
});

test("NHG customer system access is separate from the earlier partner list", () => {
  const snapshot = (version) => {
    const { files } = unpack("data/editions/" + version + ".json.gz");
    return new Map(JSON.parse(files["incidents.json"]).records.map((r) => [r.id, r]));
  };
  const before = snapshot("2026-12-24.4");
  const after = snapshot("2026-12-25.1");
  assert.equal(after.size, before.size + 1);
  for (const [id, prior] of before) assert.deepEqual(after.get(id), prior, id);
  assert.equal(after.get("SG-3232").impact.value, 134);
  const nhg = after.get("SG-0057");
  assert.equal(nhg.disclosed, "2026-12-24");
  assert.equal(nhg.discovered, "2026-12-22");
  assert.equal(nhg.occurred, null);
  assert.equal(nhg.notified, null);
  assert.deepEqual(nhg.impact, {
    value: 1100000, unit: "people", qualifier: "about", scope: "Singapore service",
  });
  assert.equal(nhg.geography.population_scope, "Singapore service");
  assert.equal(nhg.profile.exposure, "Access or sharing");
  assert.equal(nhg.citations.impact, nhg.sources[0].url);
  assert.equal(nhg.sources[0].role, "Organisation notice");
});

test("Equity Solution’s phishing date is separate from the report to the PDPC", () => {
  const snapshot = (version) => {
    const { files } = unpack("data/editions/" + version + ".json.gz");
    return new Map(JSON.parse(files["incidents.json"]).records.map((r) => [r.id, r]));
  };
  const before = snapshot("2026-12-25.1");
  const after = snapshot("2026-12-25.2");
  assert.equal(before.size, after.size);
  for (const [id, prior] of before) {
    const r = after.get(id);
    if (id !== "SG-3327") {
      assert.deepEqual(r, prior, id);
      continue;
    }
    assert.equal(prior.occurred, null);
    assert.equal(r.occurred, "2021-02-03");
    assert.equal(r.citations.occurred, r.regulatory.publication_url);
    assert.equal(r.regulatory.notified_pdpc, "2021-02-23");
    assert.equal(r.regulatory.published, "2021-08-12");
    assert.equal(r.disclosed, null);
    assert.equal(r.notified, null);
    assert.equal(r.discovered, null);
    for (const key of ["uuid", "profile", "regulatory", "impact", "geography"])
      assert.deepEqual(r[key], prior[key]);
  }
});

test("JT Legal’s phishing date is separate from the report to the PDPC", () => {
  const snapshot = (version) => {
    const { files } = unpack("data/editions/" + version + ".json.gz");
    return new Map(JSON.parse(files["incidents.json"]).records.map((r) => [r.id, r]));
  };
  const before = snapshot("2026-12-25.2");
  const after = snapshot("2026-12-25.3");
  assert.equal(before.size, after.size);
  for (const [id, prior] of before) {
    const r = after.get(id);
    if (id !== "SG-3344") {
      assert.deepEqual(r, prior, id);
      continue;
    }
    assert.equal(prior.occurred, null);
    assert.equal(r.occurred, "2021-06-04");
    assert.equal(r.citations.occurred, r.regulatory.publication_url);
    assert.equal(r.regulatory.notified_pdpc, "2021-06-16");
    assert.equal(r.regulatory.published, "2022-01-14");
    assert.equal(r.disclosed, null);
    assert.equal(r.notified, null);
    assert.equal(r.discovered, null);
    for (const key of ["uuid", "profile", "regulatory", "impact", "geography"])
      assert.deepEqual(r[key], prior[key]);
  }
});

test("SingHealth Polyclinics lost GIRO forms before the report to the PDPC", () => {
  const snapshot = (version) => {
    const { files } = unpack("data/editions/" + version + ".json.gz");
    return new Map(JSON.parse(files["incidents.json"]).records.map((r) => [r.id, r]));
  };
  const before = snapshot("2026-12-25.3");
  const after = snapshot("2026-12-25.4");
  assert.equal(before.size, after.size);
  for (const [id, prior] of before) {
    const r = after.get(id);
    if (id !== "SG-3391") {
      assert.deepEqual(r, prior, id);
      continue;
    }
    assert.equal(prior.occurred, null);
    assert.equal(r.occurred, "2021-04-21");
    assert.equal(r.citations.occurred, r.regulatory.publication_url);
    assert.equal(r.regulatory.notified_pdpc, "2021-05-31");
    assert.equal(r.regulatory.published, "2022-06-16");
    assert.equal(r.disclosed, null);
    assert.equal(r.notified, null);
    assert.equal(r.discovered, null);
    for (const key of ["uuid", "profile", "regulatory", "impact", "geography"])
      assert.deepEqual(r[key], prior[key]);
  }
});

test("COURTS guest checkout exposure has a start date and no established public disclosure date", () => {
  const snapshot = (version) => {
    const { files } = unpack("data/editions/" + version + ".json.gz");
    return new Map(JSON.parse(files["incidents.json"]).records.map((r) => [r.id, r]));
  };
  const before = snapshot("2026-12-25.4");
  const after = snapshot("2026-12-25.5");
  assert.equal(before.size, after.size);
  for (const [id, prior] of before) {
    const r = after.get(id);
    if (id !== "SG-5192") {
      assert.deepEqual(r, prior, id);
      continue;
    }
    assert.equal(prior.occurred, null);
    assert.equal(r.occurred, "2014-04-21");
    assert.equal(r.citations.occurred, r.regulatory.publication_url);
    assert.equal(r.regulatory.notified_pdpc, null);
    assert.equal(r.regulatory.published, "2019-01-21");
    assert.equal(r.disclosed, null);
    assert.equal(r.notified, null);
    assert.equal(r.discovered, null);
    for (const key of ["uuid", "profile", "regulatory", "impact", "geography"])
      assert.deepEqual(r[key], prior[key]);
  }
});

test("Tat Hong’s undertaking dates the attack and regulator notification to the same day", () => {
  const snapshot = (version) => {
    const { files } = unpack("data/editions/" + version + ".json.gz");
    return new Map(JSON.parse(files["incidents.json"]).records.map((r) => [r.id, r]));
  };
  const before = snapshot("2026-12-25.5");
  const after = snapshot("2026-12-25.6");
  assert.equal(before.size, after.size);
  const id = "SG-5399";
  assert.equal(before.get(id).occurred, null);
  for (const [key, prior] of before) {
    if (key !== id) assert.deepEqual(after.get(key), prior, key);
  }
  const row = after.get(id);
  assert.equal(row.occurred, "2022-07-11");
  assert.equal(row.citations.occurred, row.regulatory.publication_url);
  assert.equal(row.regulatory.notified_pdpc, "2022-07-11");
  assert.equal(row.regulatory.published, "2023-04-17");
  assert.equal(row.disclosed, null);
  assert.equal(row.discovered, null);
  assert.equal(row.notified, null);
  for (const key of ["uuid", "profile", "regulatory", "impact", "geography"])
    assert.deepEqual(row[key], before.get(id)[key]);
});

test("Minmed follow-up and two reported SGX filings preserve earlier records", () => {
  const snapshot = (version) => {
    const { files } = unpack("data/editions/" + version + ".json.gz");
    return new Map(JSON.parse(files["incidents.json"]).records.map((r) => [r.id, r]));
  };
  const before = snapshot("2026-12-25.6");
  const after = snapshot("2026-12-25.7");
  assert.equal(after.size, before.size + 3);
  for (const [key, prior] of before) assert.deepEqual(after.get(key), prior, key);
  const minmed = after.get("SG-0058");
  assert.equal(minmed.status, "Confirmed");
  assert.equal(minmed.disclosed, "2026-11-11");
  assert.equal(minmed.notified, "2026-11-16");
  const update = minmed.sources.find((s) => s.url === minmed.citations.notified);
  assert.equal(update.publisher, "The Straits Times");
  assert.equal(update.date_basis, "Page updated");
  assert.equal(update.published, minmed.notified);
  assert.equal(minmed.impact, null);
  for (const key of ["SG-0059", "SG-0060"]) {
    const row = after.get(key);
    assert.equal(row.status, "Reported");
    assert.equal(row.profile.facts.uncertain, true);
    assert.deepEqual(row.information, []);
    assert.equal(row.impact, null);
  }
});

test("four Reported additions preserve prior records and leave harm unscored", () => {
  const editionRows = (version) => {
    const { files } = unpack("data/editions/" + version + ".json.gz");
    return new Map(JSON.parse(files["incidents.json"]).records.map((r) => [r.id, r]));
  };
  const prior = editionRows("2026-12-25.7");
  const next = editionRows("2026-12-25.8");
  assert.equal(next.size, 422);
  for (const [id, row] of prior) assert.deepEqual(next.get(id), row, id);
  const harm = JSON.parse(gunzipSync(readFileSync("data/assessment-editions/2026-12-25.8.json.gz")));
  for (const [id, organisation] of Object.entries({
    "SG-0061": "Mustafa Group",
    "SG-0062": "Rolex Singapore",
    "SG-0063": "MoneyMax",
    "SG-0064": "iChange",
  })) {
    const row = next.get(id);
    assert.equal(row.organisation, organisation);
    assert.equal(row.status, "Reported");
    assert.equal(row.profile.facts.uncertain, true);
    assert.equal(row.impact, null);
    assert.equal(row.profile.severity, "Unassessed");
    const groups = JSON.parse(harm.exports["harm.json"]).groups.filter((g) => g.incident_id === id);
    assert.ok(groups.length);
    assert.ok(groups.every((g) => g.score === null && g.band === null && g.missing_reason));
  }
  assert.equal(next.get("SG-0062").notified, "2026-12-20");
  for (const id of ["SG-0063", "SG-0064"]) assert.deepEqual(next.get(id).information, []);
});

test("MyRepublic’s broadband correction is a subset of the December incident", () => {
  const snapshot = (version) => {
    const { files } = unpack("data/editions/" + version + ".json.gz");
    return new Map(JSON.parse(files["incidents.json"]).records.map((r) => [r.id, r]));
  };
  const previous = snapshot("2026-12-27.2");
  const current = snapshot("2026-12-28.1");
  assert.equal(current.size, 438);
  assert.equal(previous.size, current.size);
  for (const [id, row] of previous)
    if (id !== "SG-0049") assert.deepEqual(current.get(id), row, id);
  const row = current.get("SG-0049");
  assert.equal(row.impact, null);
  assert.equal(row.disclosed, "2026-12-18");
  assert.equal(row.notified, "2026-12-17");
  assert.equal(row.updates.length, 1);
  assert.equal(row.updates[0].date, "2026-12-28");
  assert.equal(row.sources.find((s) => s.url === row.citations.notified).published, "2026-12-28");
  assert.deepEqual(row.figures.map((f) => f.value), [18450, 4]);
  assert.match(row.figures[1].label, /NRIC/);
  for (const f of row.figures) {
    assert.equal(f.scope, "Singapore service");
    assert.equal(f.unit, "customers");
    assert.equal(f.source, row.updates[0].source);
  }
});

test("The PDPC total for the Singtel transfer breach includes more than the initial customer estimate", () => {
  const snapshot = (version) => {
    const { files } = unpack("data/editions/" + version + ".json.gz");
    const { records } = JSON.parse(files["incidents.json"]);
    return new Map(records.map((r) => [r.id, r]));
  };
  const previous = snapshot("2026-12-28.1");
  const current = snapshot("2026-12-29.1");
  assert.equal(current.size, previous.size);
  for (const [id, row] of previous)
    if (id !== "SG-2017") assert.deepEqual(current.get(id), row, id);
  const r = current.get("SG-2017");
  assert.equal(r.uuid, previous.get(r.id).uuid);
  assert.equal(r.occurred, "2021-01-20");
  assert.equal(r.regulatory.notified_pdpc, "2021-02-10");
  assert.equal(r.disclosed, "2021-02-11");
  assert.equal(r.notified, null);
  assert.equal(r.regulatory.published, "2022-05-19");
  assert.equal(r.regulatory.outcome, "No PDPA breach found");
  assert.equal(r.regulatory.penalty_sgd, null);
  assert.equal(r.citations.impact, r.regulatory.publication_url);
  assert.deepEqual(r.impact, {
    value: 163370,
    unit: "people",
    qualifier: "exact",
    scope: "Unknown",
  });
  assert.equal(r.profile.scale.people, r.impact.value);
  assert.equal(r.geography.population_scope, "Unknown");
  assert.deepEqual(r.figures.map((f) => f.value), [129000, 28, 45]);
  assert.equal(r.figures[0].qualifier, "about");
  assert.equal(r.figures[0].scope, "Singapore service");
  assert.equal(r.figures[0].unit, "customers");
});

test("Endowus customer notices and follow-up coverage add one Nightfall breach", () => {
  const snapshot = (name) =>
    JSON.parse(unpack("data/editions/" + name + ".json.gz").files["incidents.json"]).records;
  const before = snapshot("2026-12-29.2");
  const after = snapshot("2026-12-29.3");
  const rows = after.filter((r) => r.organisation === "Endowus");
  assert.equal(rows.length, 1);
  const [r] = rows;
  assert.equal(r.id, "SG-0081");
  assert.deepEqual(after.filter((item) => item.id !== r.id), before);
  assert.equal(r.occurred, "2026-12-24");
  assert.equal(r.disclosed, "2026-12-29");
  assert.equal(r.notified, r.disclosed);
  assert.equal(r.sources.length, 5);
  assert.equal(r.profile.facts.suppliers[0].provider, "Nightfall");
  assert.equal(r.impact, null);
  assert.equal(r.profile.scale.people, null);
  assert.deepEqual(r.updates, []);
  assert.ok(!r.information.includes("Password data"));
  assert.ok(!r.sources.some((s) => s.url.includes("live-blog")));
});

test("Singapore Pools customers and their supporting documents count as one incident", () => {
  const edition = (v) =>
    JSON.parse(unpack("data/editions/" + v + ".json.gz").files["incidents.json"]).records;
  const before = edition("2026-12-29.3");
  const after = edition("2026-12-29.4");
  const rows = after.filter((r) => r.organisation === "Singapore Pools");
  assert.equal(rows.length, 1);
  assert.equal(after.length, before.length + 1);
  const [r] = rows;
  assert.equal(r.id, "SG-0082");
  assert.equal(r.occurred, null);
  assert.equal(r.discovered, "2026-12-26");
  assert.equal(r.disclosed, "2026-12-29");
  assert.equal(r.notified, null);
  assert.deepEqual(r.impact, {
    value: 494000, unit: "customers", qualifier: "about", scope: "Singapore service",
  });
  assert.equal(r.geography.population_scope, "Singapore service");
  assert.equal(r.profile.scale.people, 494000);
  assert.equal(r.sources.length, 2);
  assert.equal(after.filter((row) => row.organisation === "Endowus").length, 1);
});

test("Advancer Global’s subsidiaries and the translated report count once", () => {
  const edition = (v) =>
    JSON.parse(unpack("data/editions/" + v + ".json.gz").files["incidents.json"]).records;
  const before = edition("2026-12-29.4");
  const after = edition("2026-12-30.1");
  const rows = after.filter(r => r.organisation === "Advancer Global");
  assert.equal(after.length, before.length + 1);
  assert.equal(rows.length, 1);
  const [r] = rows;
  assert.equal(r.id, "SG-0083");
  assert.equal(r.occurred, null);
  assert.equal(r.discovered, "2026-12-26");
  assert.equal(r.disclosed, "2026-12-29T19:48:53+08:00");
  assert.equal(r.notified, null);
  assert.equal(r.sources[0].role, "Issuer filing");
  assert.equal(r.geography.population_scope, "Unknown");
  assert.equal(r.profile.scale.people, 8000);
  assert.equal(r.impact.qualifier, "about");
});

test("Mount Alvernia portal access does not confirm access to 12,300 records", () => {
  const edition = (v) =>
    JSON.parse(unpack("data/editions/" + v + ".json.gz").files["incidents.json"]).records;
  const before = edition("2026-12-30.2");
  const after = edition("2026-12-30.3");
  const rows = after.filter(r => r.organisation === "Mount Alvernia Hospital");
  assert.equal(after.length, before.length + 1);
  assert.equal(rows.length, 1);
  const [r] = rows;
  assert.equal(r.id, "SG-0084");
  assert.equal(r.status, "Reported");
  assert.equal(r.discovered, "2026-12-24");
  assert.equal(r.disclosed, "2026-12-28");
  assert.equal(r.notified, null);
  assert.equal(r.profile.scale.people, null);
  assert.equal(r.impact, null);
  assert.equal(r.profile.exposure, "Possible exposure");
  assert.equal(r.profile.severity, "Unassessed");
  assert.match(r.citations.disclosed, /^https:\/\/mtalvernia\.sg\/news\/update-on-it-security-incident\//);
});

test("Confirmed records in 2026-12-31.1", () => {
  const rows = JSON.parse(unpack("data/editions/2026-12-31.1.json.gz").files["incidents.json"]).records;
  assert.equal(new Set(rows.map(r=>r.id)).size, rows.length);
  for (const id of ["SG-0085"]) assert.equal(rows.find(r=>r.id===id)?.status,"Confirmed");
});

test("Confirmed records in 2026-12-31.5", () => {
  const rows = JSON.parse(unpack("data/editions/2026-12-31.5.json.gz").files["incidents.json"]).records;
  assert.equal(new Set(rows.map(r=>r.id)).size, rows.length);
  for (const id of ["SG-0009"]) assert.equal(rows.find(r=>r.id===id)?.status,"Confirmed");
});

test("Confirmed records in 2027-01-01.1", () => {
  const rows = JSON.parse(unpack("data/editions/2027-01-01.1.json.gz").files["incidents.json"]).records;
  assert.equal(new Set(rows.map(r=>r.id)).size, rows.length);
  for (const id of ["SG-0086", "SG-0087"]) assert.equal(rows.find(r=>r.id===id)?.status,"Confirmed");
});

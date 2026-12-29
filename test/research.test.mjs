import test from "node:test";
import assert from "node:assert/strict";
import { records, release } from "../scripts/load.mjs";
import { timelineRow } from "../src/catalogue.js";
import { chartCSV } from "../src/chart-export.js";
import { historyPage, matchNames, stamp } from "../src/organisation.js";
import { organisations } from "../src/public-data.js";
import { providerNames, searchRecords, select } from "../src/model.js";
import { canonicalOrganisation } from "../src/pages.js";

test("Provider and ID searches select the matching incident even when a brand has a newer report", () => {
  const groups = organisations(records),
    rows = groups.get("Singapore Airlines");
  const via = matchNames(rows, "SITA");
  assert.equal(via.label, "Service provider");
  assert.equal(via.row.id, "SG-2018");
  assert.match(stamp(via.row), /4 Mar 2021/);
  assert.equal(
    matchNames(groups.get("Chan Brothers Travel"), "sg3185").row.id,
    "SG-3185",
  );
  assert.equal(
    canonicalOrganisation("Chan Brothers Travel"),
    "https://breaches.01-digital.com/organisations/chan-brothers-travel",
  );
  const html = historyPage(groups, rows, {
    edition: release.version,
    back: "#organisations",
    incident: (r) => "#" + r.id,
    organisation: (r) => canonicalOrganisation(r.organisation),
    marks: {},
  });
  assert.equal((html.match(/class=org-history id="case-SG-\d+">/g) || []).length, rows.length);
  assert.match(html, /Service provider · SITA/);
  assert.doesNotMatch(html, /Related names · [^<]*SITA/);
});

test("Compact and full timeline search agree on organisations, providers and IDs", () => {
  const compact = records.map(timelineRow);
  for (const name of new Set([
    "chanbrothers",
    "sg3185",
    "Fuji Xerox Singapore",
    ...records.flatMap(providerNames),
  ])) {
    const found = searchRecords(name);
    const ids = records.filter(found).map((r) => r.id);
    assert.ok(ids.length, name);
    assert.deepEqual(
      compact.filter(found).map((r) => r.id),
      ids,
    );
  }
});

// Test inputs here contain no embedded quotes or line breaks.
function chart(f) {
  const [names, ...data] = chartCSV(records, release, f)
    .trimEnd()
    .split("\r\n")
    .map((s) => s.slice(1, -1).split('","'));
  return data.map((line) =>
    Object.fromEntries(names.map((n, i) => [n, line[i]])),
  );
}
test("Chart downloads reproduce selected totals, zero buckets, IDs and PDPC publications", () => {
  for (const mode of ["news", "occurred", "pdpc"]) {
    for (const period of [0, 7, 28, 90, 365]) {
      const filters = { mode, period };
      const data = chart(filters);
      const expected = select(records, release.through, filters);
      assert.equal(+data[0].register_total, records.length);
      assert.equal(
        +data[0].register_with_date,
        select(records, release.through, { mode }).length,
      );
      assert.equal(+data[0].matching_incidents, expected.length);
      assert.ok(
        data[0].edition_json.endsWith(
          "/" + release.version + "/incidents.json",
        ),
      );
      assert.deepEqual(
        data
          .flatMap((x) => (x.incident_ids ? x.incident_ids.split(" | ") : []))
          .sort(),
        expected.map((r) => r.id).sort(),
      );
      for (const row of data) {
        const ids = row.incident_ids ? row.incident_ids.split(" | ") : [];
        assert.equal(+row.incidents, ids.length);
        if (mode === "pdpc") {
          assert.equal(
            +row.unique_publications,
            new Set(
              expected
                .filter((r) => ids.includes(r.id))
                .map((r) => r.regulatory.publication_url),
            ).size,
          );
          assert.equal(
            +row.voluntary_undertakings + +row.other_decisions,
            ids.length,
          );
        } else assert.equal(+row.confirmed + +row.reported, ids.length);
      }
    }
  }
  assert.throws(() => chart({ mode: "listed" }));
  const filtered = chart({ mode: "news", period: 28, q: "no match" });
  assert.equal(filtered.length, 28);
  assert.ok(
    filtered.every((r) => r.incidents === "0" && r.query === "no match"),
  );
});

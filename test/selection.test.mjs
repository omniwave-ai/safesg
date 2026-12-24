import test from "node:test";
import assert from "node:assert/strict";
import { records, release } from "../scripts/load.mjs";
import { prepareHarm } from "../scripts/harm-scores.mjs";
import { level, selectedHarm, selectedImpact } from "../src/selection.js";
import { explorerPopulation, selectionCSV } from "../src/explorer.js";
import { scoreColumn } from "../src/impact-view.js";
import { harmGroups, harmVersion } from "../src/harm-label.js";
import { tableCSV } from "../src/model.js";
import { localFigures } from "../src/geography.js";
import { origin, personalHarmPath } from "../src/pages.js";
import { editionIncident } from "../src/record-citation.js";

prepareHarm(records);

test("Each incident occupies one impact column without assigning unassessed groups a rating", () => {
  for (const r of records) {
    const groups = harmGroups(r);
    const bands = new Set(groups.map((g) => g.band).filter(Boolean));
    const partial = bands.size && groups.some((g) => !g.band);
    const label = !bands.size
      ? "No rating"
      : partial
        ? "Partly assessed"
        : bands.size === 1
          ? [...bands][0]
          : "Different levels";
    assert.equal(scoreColumn(r), label, r.id);
    if (!bands.size) assert.equal(level(r), null);
    else if (partial) {
      const count = groups.filter((g) => g.band).length;
      assert(level(r).endsWith(` (${count} of ${groups.length} groups rated)`));
    }
    else assert.doesNotMatch(level(r), /\d/);
  }
});

test("An incident download preserves its selected columns, scope and archived sources", () => {
  const hash = "#data?sector=Finance&cols=organisation%2Cpeople";
  const rows = records.filter((r) => r.sector === "Finance");
  assert(rows.length > 10);
  assert.equal(
    selectionCSV(rows, ["organisation", "people"], { release, hash }),
    tableCSV([
      [
        "id",
        "organisation",
        "people",
        "qualifier",
        "scope","analysis_people","analysis_qualifier","analysis_basis",
        "edition",
        "through_sgt",
        "edition_record",
        "source_urls",
        "view_url",
      ],
      ...rows.map((r) => [
        r.id,
        r.organisation,
        explorerPopulation(r).people, explorerPopulation(r).qualifier, explorerPopulation(r).scope,
        r.profile.scale.people,
        r.profile.scale.qualifier,
        r.profile.scale.basis,
        release.version,
        release.through,
        editionIncident(r, release.version),
        r.sources.map((s) => s.url).join(" | "),
        origin + hash,
      ]),
    ]),
  );
});

test("A matching incident retains all ratings and gaps, even when filtering on a single band", () => {
  const hash = "#data?severity=High";
  const mixed = records.find((r) => {
    const groups = harmGroups(r);
    return (
      groups.some((g) => g.band === "High") &&
      groups.some((g) => g.band !== "High")
    );
  });
  const file = selectedHarm([mixed], { release, hash });
  for (const g of harmGroups(mixed)) {
    assert(
      file.includes(
        tableCSV([
          [
            mixed.id,
            mixed.organisation,
            g.group,
            g.score,
            g.band,
            g.reason,
            g.urls.join(" | "),
            release.version,
            harmVersion,
            origin + personalHarmPath,
            release.through,
            editionIncident(mixed, release.version),
            origin + hash,
          ],
        ]),
      ),
    );
  }
  const missing = { ...mixed, id: "SG-999999" };
  const gap = selectedHarm([missing], { release, hash: "#data?severity=none" });
  assert.match(gap, /"SG-999999"/);
  assert.match(gap, /"","","","No assessment in this edition\."/);
});

test("PDPC mode preserves the publication date and a Singapore subset stays distinct from the total", () => {
  const r = records.find(
    (r) =>
      r.disclosed &&
      r.regulatory &&
      r.disclosed.slice(0, 10) !== r.regulatory.published &&
      localFigures(r)[0]?.value &&
      localFigures(r)[0].value !== r.profile.scale.people,
  );
  const local = localFigures(r)[0];
  const file = selectedImpact([r], {
    release,
    hash: "#impact?mode=pdpc&pick=gLocal",
    mode: "pdpc",
    choice: "gLocal",
    displayAmount: () => String(local.value),
  });
  assert(file.includes(`"${r.regulatory.published}","PDPC"`));
  assert(
    file.includes(
      '"local_value","local_unit","local_qualifier","local_scope","local_label"',
    ),
  );
  assert(
    file.includes(
      tableCSV([
        [local.value, local.unit, local.qualifier, local.scope, local.label],
      ]).trimEnd(),
    ),
  );
  assert(file.includes(editionIncident(r, release.version)));
});

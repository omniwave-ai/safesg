import { zip } from "./research-files.mjs";
import { canonicalOrganisation } from "../src/pages.js";
import { supplierLinks } from "../src/suppliers.js";
import fs from "node:fs";
import path from "node:path";
import {
  organisations,
  workTypes,
  worklists,
  byLatest,
  researchSummary,
} from "../src/public-data.js";

export function buildApi({ records, release, merges, requests }, dir = "dist") {
  const root = path.join(dir, "api/v1");
  fs.mkdirSync(path.join(root, "incidents"), { recursive: true });
  function write(name, data) {
    fs.writeFileSync(
      path.join(root, name),
      JSON.stringify(data, null, 2) + "\n",
    );
  }
  const common = {
    api_version: 1,
    edition: release.version,
    through: release.through,
  };
  const groups = organisations(records);
  const lists = worklists(records, requests);
  write("index.json", {
    ...common,
    release,
    incidents: records.length,
    organisations: groups.size,
    resources: {
      incidents: "incidents.json",
      organisations: "organisations.json",
      worklists: "worklists.json",
      suppliers: "suppliers.json",
      editions: "../../releases/index.json",
      full_register: "../../incidents.json",
      manifest: "../../manifest.json",
      schema: "../../schema.json",
      research_csv: "../../research.csv",
      research_manifest: "../../research-manifest.json",
    },
    merges: merges.map(({ id, into }) => ({ id, into })),
  });
  write("incidents.json", {
    ...common,
    records: [...records].sort(byLatest).map((r) => ({
      id: r.id,
      organisation: r.organisation,
      sector: r.sector,
      title: r.title,
      status: r.status,
      disclosed: r.disclosed,
      pdpc_published: r.regulatory?.published ?? null,
      ...researchSummary(r, release.version),
      record: "incidents/" + r.id + ".json",
    })),
  });
  write("organisations.json", {
    ...common,
    organisations: [...groups].map(([organisation, rows]) => ({
      organisation,
      url: canonicalOrganisation(organisation),
      incidents: rows.map((r) => r.id),
    })),
  });
  write("suppliers.json", {
    ...common,
    relationship: "Named provider and service. Shared providers do not establish a common event.",
    links: supplierLinks(records),
  });
  write("worklists.json", {
    ...common,
    tasks: Object.entries(lists).map(([key, rows]) => ({
      key,
      ...workTypes[key],
      incidents: rows.map((r) => r.id),
    })),
  });
  // Freeze examples together so a later API update cannot change a study mid-run.
  const file = (name) => fs.readFileSync(new URL(name, import.meta.url));
  fs.writeFileSync(
    path.join(dir, "safesg-starters.zip"),
    zip({
      "README.md": file("./starters/README.md"),
      "study.py": file("./starters/study.py"),
      "incidents.json": fs.readFileSync(path.join(root, "incidents.json")),
      "suppliers.json": fs.readFileSync(path.join(root, "suppliers.json")),
      "discovery.json": JSON.stringify({
        ...common,
        dates: Object.fromEntries(records.map((r) => [r.id, r.discovered ?? null])),
      }),
      LICENSE: file("../LICENSE"),
      "LICENSE-DATA.md": file("../LICENSE-DATA.md"),
    }),
  );
  const active = new Set();
  for (const r of records) {
    write("incidents/" + r.id + ".json", { ...common, record: r });
    active.add(r.id);
  }
  for (const merge of merges) {
    write("incidents/" + merge.id + ".json", { ...common, merged: merge });
    active.add(merge.id);
  }
  for (const f of fs.readdirSync(path.join(root, "incidents"))) {
    if (/^SG-[0-9]+\.json$/.test(f) && !active.has(path.basename(f, ".json")))
      fs.unlinkSync(path.join(root, "incidents", f));
  }
}

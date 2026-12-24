// Internal editorial queue. Write to a fresh path so a reviewed copy is never overwritten.
import { records, release } from "./load.mjs";
import { loadNotes, validateNotes } from "./incident-context.mjs";
import { fingerprint } from "./harm-scores.mjs";
import { contextLabels } from "../src/incident-context.js";
import { claims, labels, timings } from "../src/claims.js";
import { incidentIntro } from "../src/reader-copy.js";
import { writeFileSync } from "node:fs";
const notes = loadNotes();
const rows = records
  .map((r) => {
    const a = notes[r.id];
    const facts = a?.facts || [];
    const texts = (kind) =>
      facts
        .filter((f) => f.kind === kind)
        .map((f) => f.text)
        .join(" ");
    let stage = "Current";
    try {
      validateNotes([r], { [r.id]: a });
    } catch {
      stage = a ? "Recheck evidence" : "Research needed";
    }
    const g = r.regulatory;
    const dated =
      claims(r).filter((c) => labels[c.key]).length + r.updates.length;
    const filter =
      dated >= 5 || r.sources.length >= 5 || r.figures?.length >= 4;
    const lead =
      g?.publication_url ||
      r.sources.find((s) => s.role === "Organisation notice")?.url ||
      r.profile.source;
    return {
      Incident: r.id,
      Organisation: r.organisation,
      Stage: stage,
      "Review order": stage === "Current" ? 4 : filter ? 1 : g ? 2 : 3,
      Complex: filter ? "Yes" : "No",
      UUID: r.uuid,
      "Record revision": fingerprint(r),
      Summary: incidentIntro(r),
      "Account words": facts.reduce(
        (n, f) => n + f.text.trim().split(/\s+/).length,
        0,
      ),
      "Investigation headings": facts
        .map((f) => f.heading)
        .filter(Boolean)
        .join("\n"),
      "Topics to check": Object.entries(contextLabels)
        .filter(([kind]) => !facts.some((f) => f.kind === kind))
        .map(([, label]) => label)
        .join(" · "),
      "First signs": texts("signal"),
      Findings: texts("finding"),
      "Documented effects": texts("impact"),
      Response: texts("response"),
      Outcome: texts("outcome"),
      Uncertainty: texts("unknown"),
      "Source to inspect": lead,
      "Registered sources": r.sources.map((s) => s.url).join("\n"),
      "External searches": "",
      "Outside source and passage": "",
      "New evidence or unresolved conflict": "",
      "Editorial decision": "",
      Evidence: facts
        .map((f) => f.kind + " · " + f.locator + " · " + f.url)
        .join("\n"),
      "Current action classification": r.assessment.action,
      "Current exposure classification": r.profile.exposure,
      "Recorded start": r.occurred,
      "Recorded detection": r.discovered,
      "Calendar days to detection": timings([r], 2).measured[0]?.days,
      "First known public disclosure": r.disclosed,
      "Regulatory outcome": g?.outcome,
      "Outcome published": g?.published,
      Events: dated,
      Sources: r.sources.length,
      "Register edition": release.version,
      "Current public URL": "https://breaches.01-digital.com/incidents/" + r.id,
    };
  })
  .sort(
    (a, b) =>
      a["Review order"] - b["Review order"] ||
      b.Events - a.Events ||
      b.Sources - a.Sources ||
      a.Incident.localeCompare(b.Incident),
  );
const quote = (v) =>
  '"' +
  String(v ?? "")
    .replace(/^[=+@-]/, (x) => "'" + x)
    .replaceAll('"', '""') +
  '"';
const csv = [Object.keys(rows[0]), ...rows.map((r) => Object.values(r))]
  .map((a) => a.map(quote).join(","))
  .join("\r\n");
writeFileSync(process.argv[2], "\ufeff" + csv + "\r\n", { flag: "wx" });

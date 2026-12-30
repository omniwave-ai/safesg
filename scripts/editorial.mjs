import { focus } from "./review-focus.mjs";
import serviceCards from "../src/disruption.json" with { type: "json" };
import { currentService } from "../src/service-findings.js";
import { needsReaderReview, readerPacket } from "./reader-review.mjs";
import fs from "node:fs";
import { createHash } from "node:crypto";
import { records, release } from "./load.mjs";
import { checkNewsroom, followupBrief, profileIssues } from "./newsroom.mjs";
import entries from "../src/newsroom.json" with { type: "json" };
const args = process.argv.slice(2);
function serviceReview(r) {
  const card = serviceCards[r.id];
  const required = r.status === "Confirmed" && r.profile.exposure === "Loss of access";
  if (!required && !card) return null;
  const packet = readerPacket(r);
  return { id:r.id, organisation:r.organisation, required, evidence:packet.evidence,
    current:currentService(r, packet, card), findings:card || null, sources:packet.sources };
}
if (args.includes("--disruptions")) {
  console.log(JSON.stringify(records.map(serviceReview).filter(Boolean), null, 2));
} else if (args.includes("--reopened")) {
  const { run } = JSON.parse(fs.readFileSync(args[args.indexOf("--reopened") + 1] || ".local/review.json", "utf8"));
  if (!Array.isArray(run.reassessments)) throw Error(run.reassessment_error || "Scan lacks reassessment checks");
  const byId = new Map(records.map(r => [r.id, r]));
  const tasks = run.reassessments.map(task => {
    const r = byId.get(task.id);
    if (!r) throw Error("Reconcile scanner edition for " + task.id);
    const { groups, evidence, sources } = readerPacket(r);
    const review = focus({ groups, evidence }, entries[r.id]?.reader, task);
    return { ...task, ...review, organisation: r.organisation, edition: release.version,
      evidence, sources, groups, service:serviceReview(r), next: !review.refresh ? "Compare event date, service and groups before revising evidence" : "Refresh notes and assessment" };
  });
  tasks.sort((a,b) => a.priority - b.priority);
  console.log(JSON.stringify({ scanned: run.finished, tasks }, null, 2));
} else if (args.includes("--minimums")) {
  const queue = records.flatMap(r => {
    const packet = readerPacket(r);
    if (!packet.evidence) throw Error(r.id + " has stale evidence");
    const gaps = packet.groups.filter(g => g.gap === "details");
    if (r.status !== "Confirmed" || !gaps.length ||
      !["Access or sharing", "Copied or taken", "Offered for sale", "Publicly disclosed"].includes(r.profile.exposure)) return [];
    return [{ id: r.id, organisation: r.organisation,
      assessment: packet.groups.some(g => g.band) ? "partial" : "unrated",
      evidence: packet.evidence, gaps, sources: packet.sources, facts: packet.facts }];
  });
  console.log(JSON.stringify(queue, null, 2));
} else if (args.includes("--coverage")) {
  const queue = records
    .map((r) => {
      const { groups, evidence } = readerPacket(r);
      const missing = groups.filter((g) => !g.band);
      const state = !evidence
        ? "stale"
        : !missing.length
          ? "complete"
          : missing.length === groups.length
            ? "unrated"
            : "partial";
      return {
        id: r.id,
        organisation: r.organisation,
        status: r.status,
        assessment: state,
        copy: !entries[r.id]?.reader
          ? "pending"
          : needsReaderReview(r, entries[r.id])
            ? "stale"
            : "reviewed",
        questions: focus({ groups, evidence }, entries[r.id]?.reader).questions,
        serviceAssessed: !!serviceReview(r)?.current,
        gaps: missing.map((g) => g.gap),
        impact: r.impact,
        date: r.disclosed || r.regulatory?.published,
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date));
  console.log(JSON.stringify(queue, null, 2));
} else if (args.includes("--check")) {
  checkNewsroom(records, release.through);
  console.log(
    records.length +
      " records passed copy validation. This checks structure and revisions only.",
  );
} else {
  console.log(
    fs.readFileSync(new URL("./editorial-prompt.md", import.meta.url), "utf8"),
  );
  const groups = Map.groupBy(records, (r) => r.organisation);
  const selected = [...groups.values()]
    .filter(
      (rows) =>
        args.includes("--all") ||
        rows.some((r) => args.includes(r.id)) ||
        (!args.length &&
          (profileIssues(rows).length ||
            rows.some(
              (r) =>
                entries[r.id]?.revision !== hash(r) ||
                needsReaderReview(r, entries[r.id]) || serviceReview(r)?.current === false,
            ))),
    )
    .flat();
  if (args.length && !selected.length)
    throw Error("Supply an incident ID, --check or --all");
  for (const r of selected)
    console.log(
      JSON.stringify({
        revision: hash(r),
        original: r.title,
        record: r,
        reader: readerPacket(r),
        service: serviceReview(r),
        followups: followupBrief(r),
        profile: groups.get(r.organisation).map((row) => row.id),
        previous: entries[r.id] || null,
      }),
    );
  console.log(selected.length + " records selected for review.");
}
function hash(r) {
  return createHash("sha256").update(JSON.stringify(r)).digest("hex");
}

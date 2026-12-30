import { validateReader } from "./reader-review.mjs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import disruptions from "../src/disruption.json" with { type: "json" };
import copy from "../src/newsroom.json" with { type: "json" };
import { listingDate, shift } from "../src/model.js";
export function checkNewsroom(records, through, entries = copy) {
  const seen = new Set();
  for (const r of records) {
    const e = entries[r.id],
      message =
        r.id +
        " needs editorial review. Run npm run editorial and follow the printed prompt.";
    assert(
      e &&
        e.original === r.title &&
        e.revision ===
          createHash("sha256").update(JSON.stringify(r)).digest("hex"),
      message,
    );
    assert(
      e.headline.trim().length > 0 &&
        !/[\r\n]/.test(e.headline) &&
        e.headline.length <= 115 &&
        !/[.!?]$|^Someone |\. [A-Z][a-z]+ /.test(
          e.headline.replaceAll("St. ", "St ").replaceAll("C. ", "C "),
        ),
      message + " " + e.headline,
    );
    assert(!seen.has(e.headline), message);
    seen.add(e.headline);
    assert.equal(!!e.uncertainty, r.status === "Reported", message);
    checkDevelopments(r, e, message);
    assert(e.reader, message);
    validateReader(r, e);
    const service = disruptions[r.id];
    if (r.status === "Confirmed" && r.profile.exposure === "Loss of access") {
      assert(service, r.id + " needs a service disruption assessment");
    }
    if (service) {
      assert(service.evidence === e.reader.evidence &&
        r.sources.some(s => s.url === service.source) &&
        ["Temporary interruption", "Lasting loss", "Extent unclear"].includes(service.outcome) &&
        [service.effect, service.recovery].every(t => typeof t === "string" && t.trim() && t.length <= 350),
        r.id + " needs a current, sourced service disruption assessment");
    }
    if (listingDate(r) >= shift(through, -27))
      assert(
        e.deck?.trim() && e.advice?.trim() && e.deck !== e.headline,
        message,
      );
    assert(
      r.sources.some((s) => s.url),
      message,
    );
  }
  for (const [name, rows] of Map.groupBy(records, (r) => r.organisation)) {
    const issues = profileIssues(rows, entries);
    assert(
      !issues.length,
      name + " needs editorial review. " + issues.join(" "),
    );
  }
}

export function followupBrief(r) {
  const first = listingDate(r);
  return {
    first,
    updates: r.updates.filter((u) => u.date > first),
    decision: r.regulatory?.published > first ? r.regulatory : null,
  };
}

function checkDevelopments(r, e, message) {
  const { updates, decision } = followupBrief(r);
  const byDate = Map.groupBy(updates, (u) => u.date);
  const items = e.developments || {};
  const title = (value) =>
    typeof value === "string" &&
    value.trim() &&
    value.length <= 115 &&
    !/[\r\n]|[.!?]$/.test(value);
  assert.deepEqual(
    Object.keys(items).sort(),
    [...byDate.keys()].sort(),
    message + " Review development dates.",
  );
  for (const [date, events] of byDate) {
    const rows = Array.isArray(items[date]) ? items[date] : [items[date]];
    const issue = message + " Check developments on " + date;
    assert.equal(rows.length, events.length, issue);
    rows.forEach((item, i) => {
      assert(
        r.sources.some((s) => s.url === events[i].source),
        issue,
      );
      if (item?.omit) {
        assert(
          typeof item.omit === "string" && item.omit.trim() && !item.title,
          issue,
        );
        return;
      }
      assert(
        title(item?.title) && title(item.kind) && item.kind.length <= 32,
        issue,
      );
      if (item.body !== undefined)
        assert(typeof item.body === "string" && item.body.trim(), issue);
    });
  }
  assert(
    decision
      ? title(e.decision) &&
          r.sources.some((s) => s.url === decision.publication_url)
      : e.decision === undefined,
    message + " Check PDPC outcome.",
  );
  if (e.fineForOrganisation)
    assert(
      r.regulatory?.outcome === "Financial penalty" &&
        r.regulatory.penalty_sgd > 0,
      message,
    );
}

export function profileIssues(rows, entries = copy) {
  const issues = [];
  if (rows.length > 1) {
    const topics = rows.map((r) => entries[r.id]?.topic?.trim());
    if (
      topics.some((t) => !t || t.length > 40) ||
      new Set(topics).size !== rows.length
    )
      issues.push("Give each incident a distinct short topic.");
    if (rows.filter((r) => entries[r.id]?.overview?.trim()).length !== 1)
      issues.push("Write one overview for the organisation.");
  } else if (entries[rows[0].id]?.overview)
    issues.push("Recheck the overview after removal of a related case.");
  return issues;
}

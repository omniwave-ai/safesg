import { esc, format, tableCSV } from "./model.js";
import { claims, labels, timings } from "./claims.js";

// This supplement belongs only to the current reader. Never carry a note
// to a different incident or attach it to historical snapshots.
export const contextLabels = {
  signal: "First signs",
  finding: "Findings",
  impact: "Documented effects",
  response: "Response",
  outcome: "Outcome",
  unknown: "Limits of the evidence",
};
export function context(r, cite, note) {
  if (!note || note.uuid !== r.uuid) return "";
  const shared = note.facts.every((f) => f.url === note.facts[0].url);
  // Keep authored accounts in narrative order, even when a later discovery
  // explains an earlier event. Short accounts still group facts by topic.
  if (note.facts[0].heading) {
    const heading = "How events unfolded";
    const paragraphs = note.facts.map((fact, i) => {
      const next = note.facts[i + 1];
      const ref =
        shared || (next?.url === fact.url && !next.heading)
          ? ""
          : cite(fact.url, contextLabels[fact.kind]);
      return (
        (fact.heading ? "<h3>" + esc(fact.heading) + "</h3>" : "") +
        "<p>" +
        esc(fact.text) +
        ref +
        "</p>"
      );
    });
    return (
      '<section class="case-notes"><h2>' +
      heading +
      (shared ? cite(note.facts[0].url, heading) : "") +
      "</h2>" +
      paragraphs.join("") +
      "</section>"
    );
  }
  const groups = Object.entries(contextLabels)
    .map(([kind, label]) => ({
      label,
      facts: note.facts.filter((f) => f.kind === kind),
    }))
    .filter((g) => g.facts.length);
  const heading = groups.length === 1 ? groups[0].label : "How events unfolded";
  const paragraphs = groups.map(({ label, facts }) => {
    const text = facts
      .map(
        (f, i) =>
          esc(f.text) +
          (shared || facts[i + 1]?.url === f.url ? "" : cite(f.url, label)),
      )
      .join(" ");
    return (
      "<p>" +
      (groups.length > 1 ? "<strong>" + label + "</strong>" : "") +
      text +
      "</p>"
    );
  });
  return (
    '<section class="case-notes"><h2>' +
    heading +
    (shared ? cite(note.facts[0].url, heading) : "") +
    "</h2>" +
    paragraphs.join("") +
    "</section>"
  );
}
export function chronology(r, cite) {
  const g = r.regulatory;
  const events = claims(r)
    .filter((c) => labels[c.key] && c.value)
    .map((c) => {
      let text = labels[c.key];
      if (c.key === "published") {
        text = g.penalty_sgd
          ? "PDPC decision published · S$" +
            g.penalty_sgd.toLocaleString("en-SG") +
            " fine"
          : {
              "Financial penalty": "PDPC decision published · Shared fine",
              "Voluntary undertaking":
                "PDPC published the voluntary undertaking",
              Warning: "PDPC published its warning",
              Directions: "PDPC published its directions",
            }[g.outcome] || "PDPC published the outcome · " + esc(g.outcome);
      }
      return [c.value, text + cite(c.url, labels[c.key])];
    });
  for (const u of r.updates)
    events.push([
      u.date,
      esc(u.text) +
        cite(u.source, "Update") +
        (u.reporting?.length
          ? ' <span class="note">Also reported by</span>' +
            u.reporting.map((url) => cite(url, "Follow-up reporting")).join("")
          : ""),
    ]);
  const days = new Map();
  for (const [d, text] of events.sort(([a], [b]) => a.localeCompare(b))) {
    const day = d.slice(0, 10);
    if (!days.has(day)) days.set(day, []);
    days
      .get(day)
      .push(
        '<div class="event" data-date="' +
          esc(d) +
          '">' +
          (d.includes("T")
            ? '<time datetime="' +
              esc(d) +
              '">' +
              esc(d.slice(11, 16)) +
              " SGT</time> "
            : "") +
          text +
          "</div>",
      );
  }
  const single = events.length === 1;
  const gap = timings([r], 2).measured[0]?.days;
  return (
    '<section id="case-dates" class="notice-evidence' +
    (single ? " one-date" : "") +
    '">' +
    (single ? "" : "<h2>Timeline</h2>") +
    (gap > 0
      ? '<p class="note">Detection came ' +
        gap.toLocaleString("en-SG") +
        " calendar day" +
        (gap === 1 ? "" : "s") +
        " after the recorded start.</p>"
      : "") +
    [...days]
      .map(
        ([day, items]) =>
          '<div class=milestone><time datetime="' +
          esc(day) +
          '">' +
          format(day) +
          "</time>" +
          items.join("") +
          "</div>",
      )
      .join("") +
    "</section>"
  );
}
const topics = {
  occurred: "Incident date",
  discovered: "Detection",
  notified: "Notices to individuals",
  disclosed: "First known public disclosure",
  notified_pdpc: "PDPC notification",
  published: "Regulatory outcome",
  impact: "Affected population",
  figure: "Reported figures",
  update: "Follow-up",
  update_reporting: "Follow-up reporting",
  observed_effect: "Documented effects",
  provider_link: "Service provider",
  geographic_comparison: "Geographic scope",
  exposure: "Exposure assessment",
  geographic_basis: "Geographic scope",
  attributes: "Incident assessment",
};
export function sourceTopics(r, url) {
  if (
    r.id === "SG-3225" &&
    url === "https://mustsharenews.com/love-bonito-data-breach-fine/"
  )
    return "Follow-up coverage of the fine";
  const keys = new Set(
    claims(r)
      .filter((c) => c.url === url)
      .map((c) => c.key),
  );
  const selected = Object.keys(topics)
    .filter((k) => keys.has(k))
    .map((k) => topics[k]);
  return [...new Set(selected)].slice(0, 3).join(" · ");
}

export function contextCSV(records, release, notes) {
  const rows = [
    [
      "edition",
      "incident_id",
      "uuid",
      "organisation",
      "kind",
      "text",
      "source_url",
      "locator",
      "heading",
    ],
  ];
  for (const r of records)
    for (const f of notes[r.id].facts)
      rows.push([
        release.version,
        r.id,
        r.uuid,
        r.organisation,
        f.kind,
        f.text,
        f.url,
        f.locator,
        f.heading || "",
      ]);
  return tableCSV(rows);
}

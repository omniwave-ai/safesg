import { brand } from "./reading.js";
import { esc, format, listingDate } from "./model.js";
import { widerPicture } from "./pathways.js";
import { incidentHeadline } from "./pages.js";

// Prompts are questions for practitioners, never findings of fault. Key the
// specific ones by the reviewed headline so a changed record retires the copy.
const review = new Map([
  [
    "Financial adviser misplaced a portable drive",
    {
      label: "Review portable drive security",
      question:
        "If a portable drive goes missing, how would your team verify which files it held and whether they were encrypted?",
    },
  ],
  [
    "Koufu traces exposure to an old app backup held by a former vendor",
    {
      label: "Review vendor handovers",
      question:
        "When a vendor contract ends, who verifies that backups and test copies have been deleted or are still needed?",
    },
  ],
  [
    "Student devices remotely wiped in a separate August incident",
    {
      label: "Check student file recovery",
      question:
        "If a school device is wiped, which student files can be recovered without access to that device?",
    },
  ],
  [
    "School device portal exposed parent and staff information",
    {
      label: "Check school notification lists",
      question:
        "Can the school distinguish the people it contacted from those whose records someone actually viewed?",
    },
  ],
  [
    "Guest checkout could show an existing customer’s information",
    {
      label: "Review guest checkout privacy",
      question:
        "What can a guest see at checkout if they enter another customer’s email address?",
    },
  ],
  [
    "Online store breach exposed customer order information in 2019",
    {
      label: "Check which order details were exposed",
      question:
        "Can your team distinguish customers whose order details were accessed from those whose payment details were also taken?",
    },
  ],
]);
// Prefer the same sector AND category. Link adjacent listings in each
// cohort so older records remain reachable, even as new ones arrive.
// Only use fields shared by the full and compact readers.
function neighbours(r, group) {
  group.sort(
    (a, b) =>
      listingDate(a).localeCompare(listingDate(b)) || a.id.localeCompare(b.id),
  );
  const i = group.findIndex((x) => x.id === r.id);
  return i < 0 ? [] : group.slice(i + 1).concat(group.slice(0, i));
}

// A single recommendation still needs to give older records an incoming link.
// Prefer the closest match without taking another incident’s only candidate.
const assignments = new WeakMap();
function matchPeers(records) {
  if (assignments.has(records)) return assignments.get(records);
  const focus = new Map([
    ["SG-3353", "SG-5157"],
    ["SG-5157", "SG-3353"], // Lost portable drives
    ["SG-0003", "SG-2024"],
    ["SG-2024", "SG-0003"], // Food service records
    // The register has only one example of each of these categories.
    ["SG-0007", "SG-5228"],
    ["SG-5228", "SG-0007"], // Housing records online
    ["SG-0058", "SG-2023"],
    ["SG-2023", "SG-0058"], // Patient bookings and screening
    ["SG-1287", "SG-3225"],
    ["SG-3225", "SG-1287"], // Online checkout
  ]);
  const options = new Map();
  for (const r of records) {
    const rank = (x) =>
      x.id === focus.get(r.id)
        ? 0
        : x.category === r.category
          ? x.sector === r.sector
            ? 1
            : 2
          : 3;
    const candidates = neighbours(
      r,
      records.filter(
        (x) =>
          (x.category === r.category || x.sector === r.sector) &&
          (x.id === r.id || x.organisation !== r.organisation),
      ),
    );
    options.set(
      r.id,
      candidates.sort((a, b) => rank(a) - rank(b)),
    );
  }
  const owners = new Map(),
    result = new Map();
  function assign(id, seen) {
    if (seen.has(id)) return false;
    seen.add(id);
    const choices = options.get(id);
    const next =
      choices.find((x) => !owners.has(x.id)) ||
      choices.find(
        (x) => !focus.has(owners.get(x.id)) && assign(owners.get(x.id), seen),
      );
    if (!next) return false;
    owners.set(next.id, id);
    result.set(id, next);
    return true;
  }
  const ids = [...options.keys()].sort(
    (a, b) =>
      Number(focus.has(b)) - Number(focus.has(a)) ||
      options.get(a).length - options.get(b).length ||
      a.localeCompare(b),
  );
  for (const id of ids) assign(id, new Set());
  const matches = new Map(
    ids.map((id) => [
      id,
      [...new Set([result.get(id), ...options.get(id)].filter(Boolean))],
    ]),
  );
  assignments.set(records, matches);
  return matches;
}

export function comparisons(r, records) {
  return (matchPeers(records).get(r.id) || []).slice(0, 2);
}

export function sectorPeer(r, records) {
  const others = neighbours(
    r,
    records.filter((x) => x.sector === r.sector),
  ).filter((x) => x.organisation !== r.organisation);
  return others.find((x) => x.category === r.category) || others[0];
}

function peerMark(record, library) {
  const logo = brand(record, { library });
  if (logo) return logo;
  const initials = record.organisation
    .replace(/^The /i, "")
    .match(/[\p{L}\p{N}]+/gu)
    ?.slice(0, 2)
    .map((word) => Array.from(word)[0])
    .join("")
    .toUpperCase();
  return `<span class="peer-initials" aria-hidden="true">${esc(initials || "·")}</span>`;
}

export function comparisonSection(r, records, notices, marks) {
  const links = comparisons(r, records)
    .filter(
      (x) =>
        x.organisation !== r.organisation &&
        !notices.includes('href="#' + x.id + '"'),
    )
    .slice(0, 1);
  if (!links.length) return "";
  const prompt = review.get(r.title);
  return `<section class="case-comparison">
    <h2>Related incidents</h2>
    <ul>${links
      .map((x) => {
        const match = [
          x.sector === r.sector && x.sector,
          x.category === r.category && x.category,
        ]
          .filter(Boolean)
          .join(" · ");
        return `<li><a href="#${esc(x.id)}">${peerMark(x, marks)}<span class="compare-label">${esc(match)} · ${x.disclosed ? "Disclosed" : "PDPC publication"} ${format(listingDate(x))}</span><span>${esc(incidentHeadline(x))} <span aria-hidden="true">→</span></span></a></li>`;
      })
      .join("")}</ul>
    ${prompt ? `<details class="compare-question"><summary>${esc(prompt.label)}</summary><p>${esc(prompt.question)}</p></details>` : ""}
    ${widerPicture(r, records, null, true)}
  </section>`;
}

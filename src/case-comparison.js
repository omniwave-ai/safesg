import { brand } from "./reading.js";
import { esc, format, listingDate } from "./model.js";
import { incidentHeadline, origin } from "./pages.js";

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

export function comparisons(r, records) {
  const sector = records.filter((x) => x.sector === r.sector);
  const category = records.filter((x) => x.category === r.category);
  const both = neighbours(
    r,
    sector.filter((x) => x.category === r.category),
  );
  const alternatives = neighbours(r, category);
  const crossSector = alternatives.filter((x) => x.sector !== r.sector);
  const sameSector = neighbours(r, sector);
  const focus = {
    "SG-3353": "SG-5157", // Lost portable drives
    "SG-5157": "SG-3353",
    "SG-0003": "SG-2024", // Food service provider records
    "SG-2024": "SG-0003",
    "SG-3380": "SG-0003", // Third-party access to backup files
  }[r.id];
  const chosen = alternatives.find((x) => x.id === focus);
  // Each group links to its next sector listing, including the oldest.
  // Then favour a match on both fields over a broad category match.
  return [
    ...new Set(
      [
        chosen,
        sameSector[0],
        both[0],
        ...both.slice(-1),
        crossSector[0],
        ...alternatives,
        ...sameSector,
      ].filter(Boolean),
    ),
  ].slice(0, 2);
}

function peerMark(record, library) {
  const logo = brand(record, { library });
  if (logo) return logo;
  const initials = record.organisation.replace(/^The /i, "").match(/[\p{L}\p{N}]+/gu)
    ?.slice(0, 2).map(word => Array.from(word)[0]).join("").toUpperCase();
  return `<span class="peer-initials" aria-hidden="true">${esc(initials || "·")}</span>`;
}

export function comparisonSection(r, records, notices, marks) {
  const links = comparisons(r, records).filter(
    (x) => !notices.includes('href="#' + x.id + '"'),
  );
  if (!links.length) return "";
  const prompt = review.get(r.title);
  const base = globalThis.location?.protocol === "file:" ? origin : "/";
  const sectorPath = {
    Healthcare: "healthcare",
    Finance: "financial-services",
    Education: "education",
  }[r.sector];
  const collection = sectorPath
    ? "sectors/" + sectorPath
    : r.category === "Ransomware"
      ? "topics/ransomware"
      : r.regulatory?.publication_url
        ? "topics/pdpc-enforcement"
        : listingDate(r).startsWith("2026")
          ? "year/2026"
          : "collections";
  const label = sectorPath
    ? (r.sector === "Finance" ? "financial services" : r.sector.toLowerCase()) +
      " incidents"
    : collection === "topics/ransomware"
      ? "ransomware incidents"
      : collection === "topics/pdpc-enforcement"
        ? "PDPC decisions and undertakings"
        : collection === "year/2026"
          ? "incidents listed in 2026"
          : "sector and topic collections";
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
    <a class="compare-collections" href="${base}${collection}">Browse all ${esc(label)} →</a>
    ${prompt ? `<details class="compare-question"><summary>${esc(prompt.label)}</summary><p>${esc(prompt.question)}</p></details>` : ""}
  </section>`;
}

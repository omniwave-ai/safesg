import { esc, format, listingDate } from "./model.js";
import { incidentHeadline, origin } from "./pages.js";

// Prompts are questions for practitioners, never findings of fault. Key the
// specific ones by the reviewed headline so a changed record retires the copy.
const review = new Map([
  [
    "Financial adviser misplaced a portable drive",
    "If a portable drive goes missing, how would your team verify which files it held and whether they were encrypted?",
  ],
  [
    "Koufu traces exposure to an old app backup held by a former vendor",
    "When a vendor contract ends, who verifies that backups and test copies have been deleted or are still needed?",
  ],
  [
    "Student devices remotely wiped in a separate August incident",
    "If a school device is wiped, which student files can be recovered without access to that device?",
  ],
  [
    "School device portal exposed parent and staff information",
    "Can the school distinguish the people it contacted from those whose records someone actually viewed?",
  ],
  [
    "Guest checkout could show an existing customer’s information",
    "What can a guest see at checkout if they enter another customer’s email address?",
  ],
  [
    "Online store breach exposed customer order information in 2019",
    "Can your team distinguish customers whose order details were accessed from those whose payment details were also taken?",
  ],
]);
const byCategory = {
  Ransomware:
    "What evidence would let you distinguish files that were encrypted from files that someone copied?",
  "Misdirected email":
    "Before a message leaves, who checks that the recipient and attachment belong together?",
  "Email disclosure":
    "Which recipients can see the other addresses and attachments in a bulk message?",
  "Public exposure":
    "Could someone outside your organisation reach the same information without signing in?",
  "Data encryption":
    "When did your team last restore an encrypted system from a clean copy and check the recovered files?",
  "Under investigation":
    "What evidence would confirm whether personal information was accessed?",
  "Database access":
    "Which logs show the records a database user viewed or exported?",
  "Data loss":
    "If the original records disappear, how would you identify what was lost and what can be recovered?",
  "Data theft":
    "Which records left the organisation, and what evidence supports that conclusion?",
  "Unauthorised disclosure":
    "How could your team verify who received the information and what they could see?",
  "Unauthorised access":
    "Could your team establish which accounts and records were accessed, and when?",
  "Checkout fraud":
    "Who checks for unexpected changes to the payment page that customers see?",
};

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

export function comparisonSection(r, records, notices) {
  const links = comparisons(r, records).filter(
    (x) => !notices.includes('href="#' + x.id + '"'),
  );
  if (!links.length) return "";
  const question = review.get(r.title) || byCategory[r.category];
  const sector = records.filter((x) => x.sector === r.sector);
  const count = sector.filter((x) => x.category === r.category).length;
  const comparison =
    count === 1
      ? `This is the only one of ${sector.length} ${r.sector.toLowerCase()} records in this edition classified as “${r.category.toLowerCase()}”.`
      : `SafeSG classifies ${count} of the ${sector.length} ${r.sector.toLowerCase()} records in this edition as “${r.category.toLowerCase()}”.`;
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
    <h2>Compare incidents</h2>
    <p>${esc(comparison)}</p>
    ${question ? `<p class="compare-question"><strong>For teams reviewing this case</strong> ${esc(question)}</p>` : ""}
    <ul>${links
      .map((x) => {
        const match = [
          x.sector === r.sector && x.sector,
          x.category === r.category && x.category,
        ]
          .filter(Boolean)
          .join(" · ");
        return `<li><a href="#${esc(x.id)}"><span class="compare-label">${esc(match)} · ${x.disclosed ? "Disclosed" : "PDPC publication"} ${format(listingDate(x))}</span><span>${esc(incidentHeadline(x))} <span aria-hidden="true">→</span></span></a></li>`;
      })
      .join("")}</ul>
    <a class="compare-collections" href="${base}${collection}">Browse all ${esc(label)} →</a>
  </section>`;
}

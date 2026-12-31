import { buckets, esc, select } from "./model.js";
import { origin, incidentHeadline } from "./pages.js";
import { supplierLinks } from "./suppliers.js";
import { upcoming } from "./issue.js";

const art = (name) =>
  `<span class="sg-spot sg-spot-${name}" aria-hidden="true"></span>`;
const arrow = '<span class="sg-arrow" aria-hidden="true">→</span>';
const portable = () => globalThis.location?.protocol === "file:";

export function exploreRegister(records, through, offline = false) {
  const news = select(records, through, { mode: "news", period: 90 });
  const weeks = buckets(news, through, "news", 90);
  const peak = Math.max(1, ...weeks.map((w) => w.n));
  const plot = `<span class="sg-spot sg-spark" aria-hidden="true">${weeks
    .map(
      ({ n }) =>
        `<i${n === peak ? ' class="peak"' : ""} style="height:${(100 * n) / peak}%"></i>`,
    )
    .join("")}</span>`;
  const link = (href, picture, label, title, copy, action) =>
    `<a class="sg-choice" href="${href}">${picture}<span class="sg-label">${label}</span>
     <h3>${title}</h3><p>${copy}</p><span class="sg-go"><span>${action}</span> ${arrow}</span></a>`;
  return `<aside class="sg-discover" aria-labelledby="sg-discover-title">
    <h2 id="sg-discover-title">Explore SafeSG</h2>
    <div class="sg-choices">
      ${link(offline ? "#notices" : "/notices", art("guide"), "Notices", "Has your organisation contacted you?", "Look up a statement or check when customers were first told.", "Find a notice")}
      ${link((offline ? origin : "/") + "collections", art("health"), "Collections", "What happened in your sector?", "Browse healthcare, finance and education, or follow a topic such as ransomware.", "Browse collections")}
      ${link(offline ? "#patterns?mode=news&amp;days=90" : "/patterns", plot, "Trends", "When were breaches reported?", `See ${news.length} public disclosure${news.length === 1 ? "" : "s"} from the 90 days ending ${new Date(through + "T00:00:00Z").toLocaleDateString("en-GB", { dateStyle: "long", timeZone: "UTC" })}.`, "Explore the charts")}
    </div></aside>`;
}

export function issueFeature(offline = portable()) {
  return `<a class="sg-issue" href="${offline ? origin : "/"}quarterly">
    ${art("issue")}<div><span class="sg-label">SafeSG Quarterly · ${esc(upcoming.date)}</span>
    <h2>${esc(upcoming.title)}</h2><span class="sg-issue-copy">${esc(upcoming.summary)}</span>
    <span class="sg-go">Preview the issue ${arrow}</span></div></a>`;
}

// Only these sectors have curated pages. Every other sector has a real
// register filter, with all dates selected so the count matches the link.
const sectorPages = {
  Healthcare: [
    "healthcare",
    "health",
    "hospitals, clinics and other healthcare organisations",
  ],
  Finance: [
    "financial-services",
    "finance",
    "financial services organisations",
  ],
  Education: [
    "education",
    "education",
    "schools, universities and education providers",
  ],
};

function sectorLink(sector, records) {
  const [slug, picture, group] = sectorPages[sector] || [];
  const size = records.filter((x) => x.sector === sector).length;
  const label = sector === "Finance" ? "Financial services" : sector;
  const url = slug
    ? (portable() ? origin : "/") + "sectors/" + slug
    : (portable() ? "" : "/") +
      "#register?mode=listed&days=0&sector=" +
      encodeURIComponent(sector);
  const image =
    picture ||
    { Travel: "travel", Telecommunications: "telecom" }[sector] ||
    "trends";
  const count = size + (size === 1 ? " incident" : " incidents");
  return way(
    url,
    image,
    label + " breaches",
    group
      ? `Explore ${count} involving ${group}.`
      : `Browse ${count} in this sector across all years.`,
    "compare-collections",
  );
}

function way(url, image, heading, description, extra = "") {
  return `<a class="sg-way${extra ? " " + extra : ""}" href="${esc(url)}">
    ${art(image)}<div><h3>${esc(heading)}</h3><p>${esc(description)}</p></div>${arrow}</a>`;
}

function otherLink(r) {
  const base = portable() ? origin : "/";
  if (r.category === "Ransomware")
    return way(
      base + "topics/ransomware",
      "guide",
      "Ransomware incidents",
      "Compare what was encrypted, what was copied and which services stopped.",
    );
  if (supplierLinks([r]).length)
    return way(
      base + "topics/vendor-breaches",
      "vendor",
      "Third-party vendors",
      "Trace how a service provider handled information for another organisation.",
    );
  if (r.regulatory?.publication_url)
    return way(
      base + "topics/pdpc-enforcement",
      "decision",
      "PDPC decisions and undertakings",
      "Compare published outcomes and read the original decisions.",
    );
  if (r.sector !== "Healthcare" && r.information.includes("Identity documents"))
    return way(
      portable() ? "#guide" : "/guide",
      "guide",
      "Were identity documents involved?",
      "Check what to ask the organisation about exposed identity or travel documents.",
    );
  return way(
    portable() ? "#impact" : "/impact",
    "impact",
    "How much harm can a breach cause?",
    "Compare the number of people affected with what was exposed.",
  );
}

export function widerPicture(record, records, related, incident = false) {
  if (incident) {
    const link = record.category === "Ransomware" || supplierLinks([record]).length
      ? otherLink(record) : sectorLink(record.sector, records);
    return `<div class="sg-wider">${link}</div>`;
  }
  const next = related
    ? way(
        related.href,
        "trends",
        "Another incident in this sector",
        incidentHeadline(related.record),
      )
    : otherLink(record);
  return `<div class="sg-wider"><h2>Explore the wider picture</h2>
    ${sectorLink(record.sector, records)}${next}</div>`;
}

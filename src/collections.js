import { incidentHeadline } from "./pages.js";
import { esc, format, listingDate } from "./model.js";
import { supplierLinks } from "./suppliers.js";

// Plate numbers refer to the shared illustrations in src/design/base.js.
const plate = (n) =>
  `<img class="collection-art" src="/__collection_plates__/${n}.webp" alt="" width="418" height="418">`;
const link = (r, label) =>
  `<a href="/incidents/${esc(r.id)}">${esc(label)}</a>`;
const definitions = [
  {
    path: "/sectors/healthcare",
    name: "Healthcare",
    title: "Healthcare data breaches in Singapore",
    art: 7,
    description:
      "Where do health details surface outside a medical chart? Compare what intruders could see in support systems, staff directories and care portals.",
    match: (r) => r.sector === "Healthcare",
    heading: "What did the system hold?",
    pair: ["SG-0057", "SG-0013"],
    compare: (a, b) =>
      `The ${link(a, "NHG Health customer service system")} held chronic disease codes alongside contact details. NHG Health said the intruder did not access patient medical records. At the ${link(b, "Agency for Integrated Care")}, the notice concerned possible access to staff information. The agency found no indication that patient data was affected.`,
    audience: "healthcare teams",
    question:
      "If someone accessed a support account, which logs would show whether they opened a patient record?",
    rule: "Includes records classified under Healthcare, including incidents involving staff. A sector label alone cannot tell us whose details were involved.",
  },
  {
    path: "/sectors/financial-services",
    name: "Financial services",
    title: "Financial services data breaches in Singapore",
    art: 5,
    description:
      "Compare the information people entrusted to advisers, insurers and financial apps, from identity documents to transaction histories.",
    match: (r) => r.sector === "Finance",
    heading: "What changed when people linked an account?",
    pair: ["SG-0050", "SG-3353"],
    compare: (a, b) =>
      `For some former ${link(a, "Seedly users")} who linked financial accounts, the exposed data included balances and transactions. A different kind of financial history travelled on a ${link(b, "Manulife adviser’s lost drive")}. Files relating to 104 people included medical reports and insurance claims.`,
    audience: "financial services teams",
    question:
      "Can you trace where advisers store copies of client documents after an application closes?",
    rule: "Includes organisations classified under Finance. The records distinguish the loss of a device from confirmed access to its files.",
  },
  {
    path: "/sectors/education",
    name: "Education",
    title: "Education data breaches in Singapore",
    art: 2,
    description:
      "Follow incidents involving schools, universities and education platforms. Separate the people a school contacted from those who lost information.",
    match: (r) => r.sector === "Education",
    heading: "Two Mobile Guardian incidents, two measures",
    pair: ["SG-2027", "SG-2033"],
    compare: (a, b) =>
      `In ${link(a, "April 2024")}, the Ministry of Education emailed about 67,000 parents and 22,000 staff after someone accessed its provider’s portal. The number of records viewed remains unclear. In ${link(b, "August")}, a separate incident affected about 13,000 students. The ministry later said about one in six lost some data.`,
    audience: "schools",
    question:
      "How would you count affected students if some use more than one device?",
    rule: "Includes records classified under Education. A school and its service provider may appear together in a single record.",
  },
  {
    path: "/topics/ransomware",
    name: "Ransomware",
    title: "Ransomware incidents in Singapore",
    art: 16,
    description:
      "Compare what organisations could establish about encrypted files, copied data and disruption after a ransomware attack.",
    match: (r) => r.category === "Ransomware",
    heading: "Did anyone copy the files?",
    pair: ["SG-0032", "SG-0035"],
    compare: (a, b) =>
      `${link(a, "COURTS")} found no evidence that anyone downloaded or published the affected data. In the ${link(b, "Olam incident")}, an intruder copied files containing information about 42,351 people. The difference matters when assessing the risk to people after services resume.`,
    audience: "incident responders",
    question:
      "What evidence would distinguish files that someone encrypted from files they also copied?",
    rule: "Includes incidents classified as ransomware. Encryption alone does not establish that someone copied personal information.",
  },
  {
    path: "/topics/vendor-breaches",
    name: "Third-party vendors",
    title: "Data breaches involving service providers in Singapore",
    art: 1,
    description:
      "Trace the link between a service people recognise and the provider handling part of it. Each entry identifies a provider named in a public source.",
    match: (r, vendors) => vendors.has(r.id),
    heading: "Which part of the service was involved?",
    pair: ["SG-0020", "SG-0027"],
    compare: (a, b) =>
      `The ${link(a, "Singapore Airlines notice")} concerned bookings held by Amadeus. A smaller group of bookings may also have exposed travel document details. The ${link(b, "Singapore Land Authority notice")} identified IBM’s role in land registration systems and reported exposure of identity numbers and addresses.`,
    audience: "service owners",
    question:
      "Which records does each provider hold, and how quickly could it identify people affected by a breach?",
    rule: "Includes records with a named provider and a cited service relationship. Each incident appears once. Naming a provider does not assign fault, and multiple notices can describe one event.",
  },
  {
    path: "/topics/pdpc-enforcement",
    name: "PDPC enforcement",
    title: "Singapore PDPC decisions and undertakings",
    art: 14,
    description:
      "Read the Personal Data Protection Commission’s published outcomes alongside the incidents they concern. Compare penalties, undertakings, directions and warnings.",
    match: (r) => Boolean(r.regulatory?.publication_url),
    date: (r) => r.regulatory.published,
    heading: "How did the cases conclude?",
    pair: ["SG-0031", "SG-0032"],
    compare: (a, b) =>
      `The PDPC published a voluntary undertaking for ${link(a, "Cycle & Carriage Industries")} after an intruder downloaded customer information. In the ${link(b, "COURTS case")}, the commission imposed a financial penalty. The original publications below set out the circumstances of each outcome.`,
    audience: "compliance teams",
    question:
      "Which changes did each organisation make before the PDPC published its decision or undertaking?",
    rule: "Grouped by PDPC publication year. Counts describe incident records with published outcomes. A single publication can cover more than one incident.",
  },
  {
    path: "/year/2026",
    name: "2026",
    title: "Singapore data breaches listed in 2026",
    art: 17,
    description:
      "Read the year’s disclosures alongside older incidents that came to public attention through a 2026 PDPC publication.",
    match: (r) => listingDate(r).startsWith("2026"),
    heading: "What do the largest figures count?",
    pair: ["SG-0001", "SG-0004"],
    compare: (a, b) =>
      `${link(a, "Parking.sg")} reported access to 47,820 sessions involving 38,679 vehicle numbers. ${link(b, "Changi Airport Group")} reported about 1.7 million passengers and did not establish a Singapore resident count in the cited sources. Adding the two headline figures would mix sessions and people.`,
    audience: "researchers",
    question:
      "How would the comparison change if you counted only incidents with a known disclosure date?",
    rule: "Uses the public disclosure date where known and the PDPC publication date otherwise. An incident listed in 2026 may have happened earlier.",
  },
];
function cover(d) {
  return `<div class="collection-cover"><div><h1>${esc(d.title)}</h1><p>${esc(d.description)}</p></div>${plate(d.art)}</div>`;
}
function entry(r, d, vendors) {
  const day = (d.date || listingDate)(r);
  const dateLabel = d.date
    ? "Published"
    : r.disclosed
      ? "Disclosed"
      : "PDPC publication";
  const detail = d.date
    ? `<a href="${esc(r.regulatory.publication_url)}">PDPC · ${esc(r.regulatory.outcome)} ↗</a>`
    : d.path === "/topics/vendor-breaches"
      ? esc([...vendors.get(r.id)].join(", "))
      : esc(r.category);
  return `<li><div>${dateLabel} <time datetime="${day}">${format(day)}</time></div><div>${link(r, incidentHeadline(r))}<small>${esc(r.id)} · ${esc(r.status)} · ${detail}</small></div></li>`;
}
function archive(d, rows, vendors) {
  const date = d.date || listingDate;
  const buckets = new Map();
  for (const r of rows) {
    const day = date(r),
      key = d.path === "/year/2026" ? day.slice(0, 7) : day.slice(0, 4);
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(r);
  }
  const groups = [...buckets].map(([key, items]) => ({
    key,
    items,
    label:
      key.length === 4
        ? key
        : new Date(key + "-01T00:00:00Z").toLocaleDateString("en-GB", {
            month: "long",
            timeZone: "UTC",
          }),
  }));
  const peak = Math.max(...groups.map((g) => g.items.length));
  return `<h2 id="records">All ${rows.length} records</h2>
 ${
   groups.length > 1
     ? `<p class="collection-note">Choose a period to see its records. Counts reflect public reporting and may change as we add sources.</p>
 <div class="collection-jumps" role="group" aria-label="Records by period">${groups.map(({ key, label, items }) => `<a href="#period-${key}" aria-label="${label}, ${items.length} ${items.length === 1 ? "record" : "records"}"><span>${label}</span><b>${items.length}</b><i aria-hidden="true" style="width:${(100 * items.length) / peak}%"></i></a>`).join("")}</div>`
     : ""
 }
 ${groups.map(({ key, label, items }) => `<section class="collection-period"><h3 id="period-${key}" tabindex="-1">${label} <span>· ${items.length}</span></h3><ul>${items.map((r) => entry(r, d, vendors)).join("")}</ul></section>`).join("")}`;
}
function comparison(d, rows, related) {
  const pair = d.pair.map((id) => rows.find((r) => r.id === id));
  const count = rows.filter((r) =>
    d.date ? r.regulatory.outcome === "Financial penalty" : r.disclosed,
  ).length;
  const label = d.date
    ? "with a financial penalty"
    : "with a known disclosure date";
  return `<div class="collection-analysis"><div>
 ${pair.every(Boolean) ? `<h2>${esc(d.heading)}</h2><p>${d.compare(...pair)}</p>` : ""}
 <p class="collection-note">${esc(d.rule)} <a href="/methodology">Methodology</a></p>
 <details class="collection-question"><summary>For ${esc(d.audience)}</summary><p>${esc(d.question)}</p></details></div>
 <aside><a href="#records"><strong>${rows.length}</strong> incident records ↓</a>
 <p>${count} ${label}</p>
 ${related ? `<a href="${related.path}">${related.name} · ${related.count} shared ${related.count === 1 ? "record" : "records"} →</a>` : ""}
 <a href="/patterns${d.path.startsWith("/sectors/") ? "#patterns?mode=news&amp;days=0&amp;sector=" + encodeURIComponent(rows[0].sector) : ""}">Explore disclosure trends →</a></aside></div>`;
}
export function collections(records) {
  const vendors = new Map();
  for (const { id, provider } of supplierLinks(records)) {
    if (!vendors.has(id)) vendors.set(id, new Set());
    vendors.get(id).add(provider);
  }
  const pages = definitions
    .map((d) => {
      const date = d.date || listingDate;
      const rows = records
        .filter((r) => d.match(r, vendors))
        .sort(
          (a, b) => date(b).localeCompare(date(a)) || a.id.localeCompare(b.id),
        );
      return { ...d, rows, ids: rows.map((r) => r.id) };
    })
    .filter((d) => d.rows.length);
  const root = {
    label: "Collections",
    path: "/collections",
    title: "Singapore data breach collections",
    description:
      "Follow a sector, compare how incidents unfolded or browse a year of disclosures. An incident can appear in several collections.",
    art: 4,
    ids: [],
  };
  root.html = `<div class="collection-page">${cover(root)}${[
    ["By sector", "/sectors/"],
    ["By topic", "/topics/"],
    ["By year", "/year/"],
  ]
    .map(([title, prefix]) => {
      const subset = pages.filter((d) => d.path.startsWith(prefix));
      if (!subset.length) return "";
      return `<section class="collection-group"><h2>${title}</h2><ul>${subset.map((d) => `<li><a href="${d.path}">${plate(d.art)}<span><b>${esc(d.name)}</b>${esc(d.description)}</span><span>${d.ids.length} records →</span></a></li>`).join("")}</ul></section>`;
    })
    .join(
      "",
    )}<p class="collection-note">See <a href="/methodology">how we count incidents</a> or <a href="/read">browse the full register</a>.</p></div>`;
  return [
    root,
    ...pages.map((d) => {
      const current = new Set(d.ids);
      const related = pages
        .filter((p) => p !== d)
        .map((p) => ({
          path: p.path,
          name: p.name,
          count: p.ids.filter((id) => current.has(id)).length,
        }))
        .filter((p) => p.count)
        .sort((a, b) => b.count - a.count)[0];
      return {
        label: d.name,
        path: d.path,
        title: d.title,
        description: d.description,
        ids: d.ids,
        html: `<div class="collection-page">${cover(d)}${comparison(d, d.rows, related)}${archive(d, d.rows, vendors)}<p class="collection-note"><a href="#records">Back to records ↑</a> · <a href="/collections">All collections</a></p></div>`,
      };
    }),
  ];
}

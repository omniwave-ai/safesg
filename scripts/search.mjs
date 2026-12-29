import { analysis } from "../src/analysis.js";
import { localFinding, widerContext, readingLinks } from "../src/patterns.js";
import {headline} from "../src/newsroom.js";
import { editionDay } from "./editions.mjs";
import briefs from "../data/briefs.json" with { type: "json" };
import { starters, contributionData, contributionHub, contributionSpotlight } from "../src/contribute.js";
import { apiPage } from "../src/library.js";
import { researchPage } from "../src/research.js";
import { methodology } from "../src/impact-view.js";
import { aboutPage, newsroom, editorial } from "../src/reference.js";
import { organisations } from "../src/public-data.js";
import { canonicalOrganisation, organisationSlug } from "../src/pages.js";
import {
  pagesMeta,
  personalHarmPath,
  incidentTitle, incidentSchemaName,
  origin,
  canonicalIncident,
} from "../src/pages.js";
import { esc, format } from "../src/model.js";
import { guidanceList } from "../src/advisories.js";
import { guide } from "../src/pages.js";
export { origin, canonicalIncident };
const indexPages = [
  "register",
  "notices",
  "guide",
  "sources",
  "read",
  "data",
  "impact",
  "patterns",
  "organisations",
  "about",
  "newsroom",
  "methodology",
  personalHarmPath,
  "research",
  "quarterly",
  "analysis",
  "global-indicators",
  "contribute",
];
const address = (key) => origin + (key === "register" ? "" : key);
export function imageTags(path, alt) {
  if (!path) throw Error("Missing social artwork: " + alt);
  const image = origin + path;
  return `<meta property="og:image" content="${image}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:type" content="image/png"><meta property="og:image:alt" content="${esc(alt)}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${image}"><meta name="twitter:image:alt" content="${esc(alt)}"><link rel="apple-touch-icon" sizes="180x180" href="${origin}apple-touch-icon.png">`;
}
export function metadata(images, key, r, modified, history, release, hub) {
  const url = history
    ? canonicalOrganisation(history[0].organisation)
    : r
      ? canonicalIncident(r)
      : address(key);
  const [title, description] = history
    ? [
        history[0].organisation + " · Incident history",
        `See ${history.length} recorded incident${history.length === 1 ? "" : "s"} for ${history[0].organisation} with dates, sources and reported impact in Singapore’s breach register.`,
      ]
    : r
      ? [
          incidentTitle(r),
          r.summary.length > 175
            ? r.summary.slice(0, 170).replace(/\s+\S*$/, "") + "…"
            : r.summary,
        ]
      : hub ? [hub.title, hub.description] : pagesMeta[key];
  const shareTitle =
    (r && headline(r)) || (key === "register" ? "Singapore data breaches" : title);
  const imageKey = history
    ? "org-" + organisationSlug(history[0].organisation)
    : r?.id || key.replaceAll("/", "-");
  const page = {
    "@context": "https://schema.org",
    "@type": key === "register" ? "CollectionPage" : "WebPage",
    name: r ? incidentSchemaName(r) : title,
    url,
    description,
    inLanguage: "en-SG",
    isPartOf: { "@type": "WebSite", name: "SafeSG", url: origin },
  };
  if (r) {
    if (modified) page.dateModified = modified;
    page.citation = r.sources.map((s) => s.url);
    page.about = { "@type": "Thing", name: headline(r) };
  }
  const story = analysis.find(item => key === "analysis/" + item.slug);
  if (story) Object.assign(page, {
    "@type": "Article", headline: story.title, datePublished: story.date,
    author: { "@type": "Organization", name: "SafeSG", url: origin + "about" },
    image: origin + images.get(imageKey),
    isPartOf: { "@type": "CollectionPage", name: "SafeSG Analysis", url: origin + "analysis" },
  });
  if (key === "analysis") Object.assign(page, {
    "@type": "CollectionPage",
    hasPart: analysis.map(item => ({ "@type": "Article", url: origin + "analysis/" + item.slug })),
  });
  if (hub) {
    page["@type"] = "CollectionPage";
    page.hasPart = hub.ids.map(id => ({"@type":"WebPage", url:origin+"incidents/"+id}));
  }
  if (history) {
    page["@type"] = "CollectionPage";
    page.hasPart = history.map((item) => ({
      "@type": "WebPage",
      url: canonicalIncident(item),
    }));
  }
  if (key === "data" && release)
    Object.assign(page, {
      "@type": "Dataset",
      identifier: origin + "releases/" + release.version + "/manifest.json",
      version: release.version,
      dateModified: release.compiled,
      creator: {
        "@type": "Organization",
        name: "SafeSG contributors",
        url: origin + "about",
      },
      license: "https://creativecommons.org/licenses/by/4.0/",
      isAccessibleForFree: true,
      measurementTechnique: origin + "methodology",
      spatialCoverage: { "@type": "Place", name: "Singapore" },
      distribution: ["incidents.csv", "incidents.json"].map((file) => ({
        "@type": "DataDownload",
        name: "SafeSG " + release.version + " " + file,
        contentUrl: origin + "releases/" + release.version + "/" + file,
        encodingFormat: file.endsWith("csv") ? "text/csv" : "application/json",
      })),
    });
  if (key === "guide") page.dateModified = "2026-12-16";
  return `<title>${esc(title)} · SafeSG</title><meta name="description" content="${esc(description)}"><link rel="canonical" href="${url}">
<link rel="alternate" type="application/rss+xml" title="SafeSG public disclosures" href="${origin}disclosures.xml">
<link rel="alternate" type="application/rss+xml" title="SafeSG updates and corrections" href="${origin}updates.xml">
${imageTags(images.get(imageKey), r ? shareTitle + " · " + r.status : shareTitle)}
<meta property="og:site_name" content="SafeSG"><meta name="twitter:title" content="${esc(shareTitle)} · SafeSG"><meta name="twitter:description" content="${esc(description)}">
<meta property="og:title" content="${esc(shareTitle)} · SafeSG"><meta property="og:type" content="${story ? "article" : "website"}"><meta property="og:url" content="${url}"><meta property="og:description" content="${esc(description)}">
<script type="application/ld+json">${JSON.stringify(page).replaceAll("<", "\\u003c")}</script>`;
}

export function searchFiles(write, records, release, modified, reports = [], hubs = []) {
  const links = indexPages.map((key) => [
    address(key),
    key === "guide"
      ? "2026-12-16"
      : [
            "read",
            "register",
            "data",
            "notices",
            "impact",
            "patterns",
            "organisations",
          ].includes(key)
        ? editionDay(release)
        : null,
  ]);
  for (const item of analysis) links.push([origin + "analysis/" + item.slug, item.date]);
  for (const hub of hubs) links.push([origin + hub.path.slice(1), null]);
  for (const report of reports) links.push([origin + report, null]);
  // Incident dates can predate the register by years. Use verified changes only.
  for (const r of records)
    links.push([canonicalIncident(r), modified.get(r.id)]);
  for (const [name, rows] of organisations(records))
    if (rows.length > 1) links.push([canonicalOrganisation(name), null]);
  write(
    "sitemap.xml",
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
      links
        .map(
          ([url, day]) =>
            "<url><loc>" +
            esc(url) +
            "</loc>" +
            (day ? "<lastmod>" + day + "</lastmod>" : "") +
            "</url>",
        )
        .join("\n") +
      "\n</urlset>\n",
  );
  write(
    "robots.txt",
    "User-agent: *\nAllow: /\nDisallow: /private/\n\nSitemap: " +
      origin +
      "sitemap.xml\n",
  );
}

// Provide useful page-specific HTML while the interactive dataset loads.
export function sectionPreview(key, records, release) {
  const [title, summary] = pagesMeta[key];
  const incidentLink = (r) =>
    '<a href="incidents/' +
    r.id +
    '.html">' +
    esc(r.organisation) +
    " · " +
    esc(headline(r)) +
    "</a>";
  const news = records
    .filter((r) => r.disclosed)
    .sort((a, b) => b.disclosed.localeCompare(a.disclosed));
  const count = records.filter((r) => r.regulatory).length;
  const browse =
    '<p><a href="read.html#register">Browse the full register →</a></p>';
  const latest =
    "<ul>" +
    news
      .slice(0, 6)
      .map((r) => "<li>" + incidentLink(r) + "</li>")
      .join("") +
    "</ul>";
  let content = "";
  const routes = (html) =>
    html
      .replace(
        /href="#(SG-\d+)(?:\?from=(?:research|notices))?"/g,
        'href="incidents/$1"',
      )
      .replace(
        /href="#(newsroom|research|worklists|data|api|contribute|releases|organisations|sources|method|notices|guide)"/g,
        (_, p) => 'href="' + (p === "method" ? "methodology" : p) + '"',
      )
      .replace(
        /href="#(register|archive|impact|patterns)/g,
        'href="index.html#$1',
      );
  if (key === "about") return routes(aboutPage());
  if (key === "api") return routes(apiPage(records, release));
  if (key === "methodology") return routes(methodology + editorial);
  if (key === "newsroom") return routes(newsroom(records, release));
  if (key === "research")
    return routes(researchPage(release, briefs, "", records));
  if (key === "contribute" || key === "worklists") {
    const { issue, email } = contributionData(records, {});
    return `<div class="contribution">
      <h1>${key === "contribute" ? "Contribute to SafeSG" : "Contributor tasks"}</h1>
      ${key === "contribute" ? `<p>Help us check Singapore’s breach records, test our methods or build with the data.</p>${routes(contributionHub(records, true))}` : ""}
      <p><a href="read.html#register">Find a record to correct</a> or tell us about a new incident.</p>
      <h2>Share a source</h2>
      <p>Include the public link, publication date, Singapore connection and the fact you can verify. Leave out personal data, private messages and leaked files.</p>
      <p><a href="${esc(email)}">Email a source</a> to 01 Digital’s general inbox or <a href="${esc(issue)}">use GitHub (public)</a>. An editor checks contributions before publication.</p>
      <h2>Open questions</h2>
      <ul class="starter-list">${starters(records, null, "open")}</ul>
      <a href="worklists">Browse all contributor tasks →</a>
      <details><summary>Practise checking a source</summary><ul class="starter-list">${starters(records, null, "practice")}</ul></details>
      <p><a href="api/v1/worklists.json">All contributor tasks (JSON)</a></p>
      ${key === "contribute" ? routes(contributionSpotlight(records)) : ""}
    </div>`;
  }
  if (key === "guide")
    return guide
      .replaceAll('href="#notices"', 'href="notices"')
      .replaceAll('href="#register"', 'href="./"');
  if (key === "notices")
    content =
      guidanceList(release.through).replace(
        /href="#(SG-\d+)(?:\?from=(?:research|notices))?"/g,
        'href="incidents/$1.html"',
      ) +
      '<p><a href="guide">What to do after a breach</a></p>' +
      latest;
  else if (key === "releases")
    content =
      '<p><a href="releases/index.json">Saved editions</a> · <a href="updates.xml">Updates and corrections RSS</a></p>';
  else if (key === "data")
    content =
      "<p>" +
      records.length +
      " incidents through " +
      format(release.through) +
      '</p><p><a href="incidents.csv">Download CSV</a> · <a href="incidents.json">Download JSON</a> · <a href="disclosures.xml">RSS feed</a></p>';
  else if (key === "sources")
    content =
      "<p>" +
      news.length +
      " incidents have dated disclosures and " +
      count +
      ' have a PDPC publication. A record can have both.</p><p><a href="https://www.pdpc.gov.sg/organisations/regulations-decisions/enforcement-decisions">PDPC decisions</a> · <a href="https://www.channelnewsasia.com/topic/data-breach">CNA reports</a></p>';
  else if (key === "patterns") {
    content = localFinding(records,release,true) + widerContext() + readingLinks();
  } else if (key === "organisations") {
    content =
      "<h2>Organisations with multiple incidents</h2><ul>" +
      [...organisations(records)]
        .filter(([, rows]) => rows.length > 1)
        .map(
          ([name, rows]) =>
            `<li><a href="organisations/${organisationSlug(name)}.html">${esc(name)} · ${rows.length} incidents</a></li>`,
        )
        .join("") +
      "</ul>";
  } else if (key === "impact") content = latest;
  return (
    "<h1>" + esc(title) + "</h1><p>" + esc(summary) + "</p>" + content + browse
  );
}

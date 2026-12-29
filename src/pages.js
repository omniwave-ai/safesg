import { analysis, seriesDescription } from "./analysis.js";
import {headline,editorial} from "./newsroom.js";
// Human-readable titles for both server-rendered pages and in-page navigation.
export const origin = "https://breaches.01-digital.com/";
export const canonicalIncident = (r) => origin + "incidents/" + r.id;
// Stable across ordering, disclosures, and additional incidents.
export const organisationSlug = (name) =>
  name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
export const canonicalOrganisation = (name) =>
  origin + "organisations/" + organisationSlug(name);
export const personalHarmPath = "methodology/personal-harm";
export const pagesMeta = {
  "global-indicators": ["Global Indicators", "Explore monthly vulnerability disclosures, evidence of exploitation, reported phishing sites and third-party involvement in breaches."],
  analysis: ["SafeSG Analysis", seriesDescription],
  ...Object.fromEntries(analysis.map(item => ["analysis/" + item.slug, [item.title, item.summary]])),
  [personalHarmPath]: [
    "How the SafeSG harm score works",
    "See how SafeSG rates the potential harm from a data breach on a scale of 1 to 100, using Singapore’s HIV Registry disclosure as a worked example.",
  ],
  newsroom: [
    "Singapore Data Breaches for Journalists",
    "Trace Singapore incident reports to their sources, interpret the dates and cite the exact SafeSG edition used in a story.",
  ],
  methodology: [
    "SafeSG Methodology and Corrections",
    "Read how SafeSG evaluates evidence, separates public disclosures from regulatory decisions, records uncertainty and handles corrections.",
  ],
  quarterly: [
    "SafeSG Quarterly",
    "Get our free quarterly newsletter on Singapore data breaches. Each issue investigates one question and links to the original evidence.",
  ],
  research: [
    "Singapore Breach Research and Replication Files",
    "Explore open questions, reproduce a quarterly finding and check SafeSG’s definitions, file hashes and coverage.",
  ],
  contribute: [
    "Contribute to SafeSG",
    "Share a source, review SafeSG’s research or build with Singapore breach data. Contact the team behind the open source project.",
  ],
  register: [
    "Singapore Data Breaches Today & Latest Updates",
    "An open register of public disclosures and PDPC decisions linked to Singapore, with incident timelines, reported impact and original sources.",
  ],
  read: [
    "Singapore Data Breach List and PDPC Decisions",
    "Browse Singapore breach reports and PDPC publications by date. Open any entry for its sources, affected information and advice.",
  ],
  notices: [
    "Data Breach Notices & Security Advisories in Singapore",
    "Find customer notifications, actions for affected people, and selected security guidance from Singapore’s Cyber Security Agency.",
  ],
  data: [
    "Singapore Data Breach Dataset and Downloads",
    "Search and download Singapore data breach reports, impact estimates, source links and PDPC publication dates as open data in CSV and JSON.",
  ],
  impact: [
    "Impact of Singapore Data Breaches",
    "Explore the information exposed, how many people may be affected and what reported population figures cover.",
  ],
  patterns: [
    "Singapore Data Breach Statistics and Trends",
    "Explore Singapore breach disclosures and decisions by year, sector and reported category. Compare public disclosure with regulatory publication.",
  ],
  organisations: [
    "Singapore Data Breaches by Organisation",
    "Look up companies and public bodies named in Singapore breach reports. Compare separate events and aliases across the register.",
  ],
  sources: [
    "Singapore Breach Reporting Sources and Coverage",
    "Review SafeSG’s sources, verification times and coverage, including PDPC publications, issuer announcements and original reporting.",
  ],
  about: [
    "About SafeSG and Its Open Data",
    "SafeSG is an open-source record of data breaches linked to Singapore. Check a notice, trace a source, reuse the data or help verify a fact.",
  ],
  guide: [
    "What to Do After a Data Breach in Singapore",
    "Check a breach notice, protect your accounts, recognise impersonation and find Singapore’s official help channels.",
  ],
  releases: [
    "SafeSG Data Releases",
    "Check the version history and download past public editions of the SafeSG register.",
  ],
  api: [
    "SafeSG Data API",
    "Build with Singapore incident records, try offline Python examples and explore SafeSG’s public JSON files.",
  ],
  worklists: [
    "SafeSG Contributor Tasks",
    "Find gaps in the public register and contribute original, dated sources.",
  ],
};

// The displayed headline is already reviewed, including exposure qualifiers.
// Keep publication status in structured metadata and in the dated article label.
export function incidentHeadline(r) {
  if(editorial(r).headline) return headline(r);
  if (
    r.title === "Financial adviser misplaced a portable drive" &&
    r.id === "SG-3353" &&
    r.summary?.includes("unencrypted drive with files relating to 104 people")
  )
    return "Manulife Singapore adviser lost an unencrypted drive with 104 people’s data";
  if (
    r.title ===
      "Koufu traces exposure to an old app backup held by a former vendor" &&
    r.id === "SG-0003"
  )
    return "Koufu Eat traces data exposure to a former vendor’s app backup";
  if (r.id === "SG-0057" && r.title.startsWith("NHG Health ")) return r.title;
  return r.title.toLowerCase().includes(r.organisation.toLowerCase())
    ? r.title
    : r.organisation + " · " + r.title;
}

export function incidentTitle(r) {
  return incidentHeadline(r) + " · " + r.id;
}

export function incidentSchemaName(r) {
  const year = (r.disclosed || r.regulatory.published).slice(0, 4);
  const subject = !r.disclosed
    ? r.regulatory.outcome === "Voluntary undertaking"
      ? "PDPC voluntary undertaking"
      : "PDPC decision"
    : r.status === "Reported"
      ? "Possible data exposure reported"
      : "Data incident disclosed";
  return r.organisation + " · " + subject + " (" + year + ") · " + r.id;
}

export const guide = `<h1>What to do after a data breach in Singapore</h1>
<p>If you’ve lost money or given a scammer access to your bank account, <a href="https://www.scamshield.gov.sg/bank-s-anti-scam-hotline/">call your bank immediately</a> and <a href="https://eservices1.police.gov.sg/phub/eservices/landingpage/police-report">make a police report</a>.</p>
<h2>Check the notice</h2>
<p>Open the organisation’s app or type its address yourself. <a href="#notices">Find the company notice</a> and check which service, dates and customers it covers. An incident affecting a company doesn’t tell you whether your own record was involved.</p>
<h2>If your contact details were exposed</h2>
<p>Someone who knows your name, booking or order number may still be impersonating the company. Confirm unexpected payment or delivery requests using contact details you already trust. If you’re unsure, call <a href="https://www.scamshield.gov.sg/">ScamShield at 1799</a>.</p>
<h2>If your password was exposed</h2>
<p>Change it from the official app or website. Change it anywhere else you reused it, starting with email. Turn on two-factor authentication and check for unfamiliar sign-ins.</p>
<h2>If your identity or travel documents were involved</h2>
<p>Ask the organisation which fields or images were involved. Contact the issuing authority through its normal channels if you need advice. Keep identity numbers and document images out of public reports.</p>
<h2>Keep checking for updates</h2>
<p>Look for corrections to the original notice and check account activity. See <a href="https://www.csa.gov.sg/alerts-and-advisories/advisories/ad-2020-009/">CSA’s data breach guidance</a>.</p>
<div class="sg-onward"><a href="#notices">Check a company notice →</a><a href="#register">Browse recent incidents →</a></div>
<p class="note">Reviewed 16 December 2026 · SafeSG is an independent public resource.</p>`;

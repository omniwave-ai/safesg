import { issueFeature } from "./pathways.js";
import { contactDraft } from "./contact.js";
import { projectSection } from "./projects.js";
import { datasetCitation, contact } from "./reference.js";
import { esc, format } from "./model.js";
import { origin } from "./pages.js";
import { noticeAnalysis } from "./notices.js";
export function researchPage(release, briefs, base = "", records = []) {
  const v = esc(release.version);
  return `<div class="resource-page">
  <h1>Research and downloads</h1>
  <p>Edition ${v} · Through ${format(release.through)}</p>
  <div class="resource-links"><a href="${base}research.xlsx" download>Excel workbook ↓</a><a href="${base}research.csv" download>Research CSV ↓</a></div>
  ${datasetCitation(release)}
  ${issueFeature()}
  ${projectSection(base)}
  <aside class="report-row"><h2>12 of 19 SafeSG entries told readers where to get help</h2>
  <p>We reviewed disclosures from 22 Nov to 19 Dec 2026. In 18 entries we suggested a step readers could take.</p>
  <p>Those figures cover <a href="${origin}releases/2026-12-19.3/manifest.json">edition 2026-12-19.3</a>. The review uncovered a contact for Atlas Kitchen that we had missed.</p>
  <div class="resource-links"><a href="${base}reports/2026-12-19-notices">Read the review →</a><a href="${base}reports/2026-12-19-notices.csv" download>Check all 19 rows ↓</a></div></aside>
  ${records.length ? `<details class="explain notice-analysis"><summary>Notice coverage and timing in the current edition</summary>${noticeAnalysis(records, release.through)}</details>` : ""}
  ${briefs
    .map((b) => {
      const path = base + "reports/" + b.quarter.toLowerCase();
      return `<aside class="report-row"><h2>${esc(b.quarter)} · ${esc(b.headline)}</h2>
    <p>${esc(b.exampleText)}</p>
    <div class="resource-links"><a href="${path}">Read the brief →</a><a href="${path}.csv" download>Evidence CSV ↓</a><a href="${path}.zip" download>Offline verification ZIP ↓</a></div>
    <details class="explain"><summary>Run the check offline</summary>
    <p>Use edition ${esc(b.edition)} for this brief. Filter the evidence CSV to <code>in_timeline</code> and count unique incident IDs. Check <code>listed_by</code> to separate disclosures from regulatory publications.</p>
    <p>Unzip the files. Run this command inside the extracted folder.</p>
    <p><code>python3 check_brief.py ${esc(b.quarter.toLowerCase())}.csv --edition-dir .</code></p>
    <p>To assemble the same files yourself, save the evidence CSV with the <a href="${base}check_brief.py" download>verification script</a>, <a href="${origin}releases/${esc(b.edition)}/incidents.json">edition JSON</a> and <a href="${origin}releases/${esc(b.edition)}/manifest.json">manifest</a>.</p></details></aside>`;
    })
    .join("")}
  <h2>Work with the current edition</h2>
  <p>This edition covers selected public records through ${format(release.through)}. Each row in the main file describes one incident. Several retailers can report the same supplier breach, so listing totals can exceed the number of attacks.</p>
  <div class="resource-links"><a href="${base}releases/${v}/geography.csv" download>Population breakdown ↓</a><a href="#data">Explore the data →</a></div>
  <p>Match the population breakdown to the research CSV by incident ID. A local figure can be part of a wider total. For <a href="${origin}releases/${v}/incidents/SG-3225">Love, Bonito in 2019</a>, the 5,561 customers overall included 4,474 people in Singapore.</p>
  <p class="note">Edition ${v} · Dates in Singapore time · Original data under <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. Credit SafeSG contributors, link to the edition and licence, and describe any changes. Third-party sources retain their own terms.</p>
  <dl class="metric-lines">
    <div><dt>In a spreadsheet</dt><dd>Start with the workbook. Filter <code>listed_by</code> before grouping by year. A regulatory listing can refer to an event several years earlier.</dd></div>
    <div><dt>In Python or R</dt><dd>Download a script to fetch the original CSV, verify its checksum and reproduce the counts. Each download names the edition it checks.<div class="resource-links"><a href="${base}research.py" download>Python ↓</a><a href="${base}research.R" download>R ↓</a></div></dd></div>
    <div><dt>Via the public API</dt><dd>Get the <a href="${base}api/v1/incidents.json">incident summaries</a> or read the <a href="#api">API guide</a>. Use the ID to join records and <code>edition_record</code> to link to the cited version.</dd></div>
    <div><dt>Source history</dt><dd><a href="${base}source-history.csv" download>Download the citation log (CSV)</a>. See when each link appeared, changed or was removed. “In SafeSG by” uses the earliest saved edition. A separate check date appears when we recorded a review of the source.</dd></div>
    <div><dt>Shared providers</dt><dd><a href="${base}api/v1/suppliers.json">Download provider links and sources</a>. A provider can appear in several cases. Check the dates and the evidence before treating them as one event.</dd></div>
    <div><dt>For replication</dt><dd>Keep your filters, dates and units. Save the <a href="${base}research-manifest.json">research file checksums</a>. <a href="#releases">Compare editions</a> when checking an older result.</dd></div>
  </dl>
  <details class="explain"><summary>Missing counts and geographic scope</summary><p>A missing people count can mean an upper bound, a non-person unit, several groups, uncertain access or no figure. Read <code>scale_basis</code> and the reported unit. A local service can have overseas customers. People can appear in several incidents. Adding every count will overstate the number of distinct individuals.</p></details>
  <details class="explain"><summary>How SafeSG relates to VERIS</summary><p>SafeSG draws on the <a href="https://verisframework.org/">VERIS</a> vocabulary for actor, action, asset and the affected security attributes. We use a local schema and keep unknowns explicit. <a href="https://github.com/omniwave-ai/safesg/blob/main/RESEARCH.md">Field mapping and examples →</a></p></details>
  <div class="sg-onward"><a href="#data">Explore open data →</a><a href="#api">Use the API →</a><a href="#contribute">Contribute to SafeSG →</a></div>
  <h2>Review our research</h2>
  <p>Our study measures the time between notification to the PDPC and publication of its findings. It cannot tell us when people were warned. We’re looking for an independent reviewer to check the calculations and source dates.</p>
  <p><a href="${contactDraft("independent review", "I’d like to review [study or question]. My work focuses on [area].", "I could check [method, classification or result] by [date].", "Any relevant affiliations or potential conflicts are [details or none].").replace("&body=", "&amp;body=")}">Volunteer to review the study →</a> · <a href="https://github.com/omniwave-ai/safesg/blob/main/REVIEWING.md">How review works</a> · <a href="#worklists">Verify one fact →</a></p>
  <p class="note">Used SafeSG in your work? Send the published link and edition to ${contact}, 01 Digital’s general inbox. Send public material only.</p></div>`;
}

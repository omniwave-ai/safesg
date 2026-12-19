import { datasetCitation, contact } from "./reference.js";
import { esc, format } from "./model.js";
import { origin } from "./pages.js";
export function researchPage(release, briefs, base = "") {
  const v = esc(release.version);
  return `<div class="resource-page">
  <h1>Research and downloads</h1>
  <p>Use these files to study public reporting on Singapore-linked data breaches. Each row has one incident ID. Several retailers can report the same supplier breach, so listing totals can exceed the number of attacks. The register covers selected public records through ${format(release.through)}.</p>
  <div class="resource-links"><a href="${base}research.xlsx" download>Excel workbook ↓</a><a href="${base}research.csv" download>Research CSV ↓</a><a href="${base}releases/${v}/geography.csv" download>Population breakdown ↓</a><a href="#data">Explore the data →</a></div>
  <p>Match the population breakdown to the research CSV by incident ID. A local figure can be part of a wider total. For <a href="${origin}releases/${v}/incidents/SG-3225">Love, Bonito in 2019</a>, the 5,561 customers overall included 4,474 people in Singapore.</p>
  <p class="note">Edition ${v} · Dates in Singapore time · Original data under <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. Credit SafeSG contributors, link to the edition and licence, and describe any changes. Third-party sources retain their own terms.</p>
  ${datasetCitation(release)}
  <h2>Reproduce a published finding</h2>
  <aside class="example-box"><h3>Could readers find help after a breach?</h3>
  <p>We checked four weeks of public disclosures and found an enquiry contact we had missed. See what changed for Atlas Kitchen.</p>
  <div class="resource-links"><a href="${base}reports/2026-12-19-notices">Read the review →</a><a href="${base}reports/2026-12-19-notices.csv" download>Check all 19 rows ↓</a></div></aside>
  ${briefs
    .map((b) => {
      const path = base + "reports/" + b.quarter.toLowerCase();
      return `<aside class="example-box"><h2>${esc(b.quarter)} · ${esc(b.headline)}</h2>
    <p>Use edition ${esc(b.edition)} for this brief. Filter the evidence CSV to <code>in_timeline</code> and count unique incident IDs. Check <code>listed_by</code> to separate disclosures from regulatory publications.</p>
    <div class="resource-links"><a href="${path}">Read the brief →</a><a href="${path}.csv" download>Evidence CSV ↓</a><a href="${path}.zip" download>Offline verification ZIP ↓</a></div>
    <details class="explain"><summary>Run the check offline</summary>
    <p>Unzip the files. Run this command inside the extracted folder.</p>
    <p><code>python3 check_brief.py ${esc(b.quarter.toLowerCase())}.csv --edition-dir .</code></p>
    <p>To assemble the same files yourself, save the evidence CSV with the <a href="${base}check_brief.py" download>verification script</a>, <a href="${origin}releases/${esc(b.edition)}/incidents.json">edition JSON</a> and <a href="${origin}releases/${esc(b.edition)}/manifest.json">manifest</a>.</p></details></aside>`;
    })
    .join("")}
  <h2>Work with the current edition</h2>
  <dl class="metric-lines">
    <div><dt>In a spreadsheet</dt><dd>Start with the workbook. Filter <code>listed_by</code> before grouping by year. A regulatory listing can refer to an event several years earlier.</dd></div>
    <div><dt>In Python or R</dt><dd>Download a script to fetch the original CSV, verify its checksum and reproduce the counts. Each download names the edition it checks.<div class="resource-links"><a href="${base}research.py" download>Python ↓</a><a href="${base}research.R" download>R ↓</a></div></dd></div>
    <div><dt>Via the public API</dt><dd>Get the <a href="${base}api/v1/incidents.json">incident summaries</a> or read the <a href="#api">API guide</a>. Use the ID to join records and <code>edition_record</code> to link to the cited version.</dd></div>
    <div><dt>Shared providers</dt><dd><a href="${base}api/v1/suppliers.json">Download provider links and sources</a>. A provider can appear in several cases. Check the dates and the evidence before treating them as one event.</dd></div>
    <div><dt>For replication</dt><dd>Keep your filters, dates and units. Save the <a href="${base}research-manifest.json">research file checksums</a>. <a href="#releases">Compare editions</a> when checking an older result.</dd></div>
  </dl>
  <details class="explain"><summary>Missing counts and geographic scope</summary><p>A missing people count can mean an upper bound, a non-person unit, several groups, uncertain access or no figure. Read <code>scale_basis</code> and the reported unit. A local service can have overseas customers. People can appear in several incidents. Adding every count will overstate the number of distinct individuals.</p></details>
  <details class="explain"><summary>How SafeSG relates to VERIS</summary><p>SafeSG draws on the <a href="https://verisframework.org/">VERIS</a> vocabulary for actor, action, asset and the affected security attributes. We use a local schema and keep unknowns explicit. <a href="https://github.com/omniwave-ai/safesg/blob/main/RESEARCH.md">Field mapping and examples →</a></p></details>
  <h2>Check a finding yourself</h2>
  <p>Start with the <a href="${base}reports/2026-q3.csv">July–September 2026 evidence</a>. How many distinct cases appeared that quarter? How many were first reported then? Tell us which rows you used and where you disagree. <a href="mailto:hello@01-digital.com?subject=SafeSG%20quarterly%20check">Send a calculation or correction</a>.</p>
  <h2>Review our research</h2>
  <p>We welcome independent checks of calculations and source interpretation. One open question is how much time elapses between documented notification to the PDPC and publication of an outcome. This interval cannot tell us when people were warned. The study is awaiting independent review.</p>
  <p><a href="mailto:hello@01-digital.com?subject=SafeSG%20independent%20review">Volunteer to review the study →</a> · <a href="https://github.com/omniwave-ai/safesg/blob/main/REVIEWING.md">How review works</a> · <a href="#worklists">Verify one fact →</a></p>
  <p class="note">Used SafeSG in your work? Send the published link and edition to ${contact}, 01 Digital’s general inbox. Send public material only.</p></div>`;
}

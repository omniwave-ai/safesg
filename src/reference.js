import { esc, format } from "./model.js";
import { origin } from "./pages.js";

export const contact =
  '<a href="mailto:hello@01-digital.com?subject=SafeSG%20editorial%20enquiry">hello@01-digital.com</a>';
export const editorial = `<h2>Who is responsible?</h2>
<p>The SafeSG maintainers set the publication rules and review disputed cases. 01 Digital supports the project. SafeSG has no government affiliation.</p>
<p>Codex can add confirmed cases and correct existing ones after checking public evidence. We look for direct confirmation from the organisation or an authority, or two independent reports that establish the same fact. Copies of one statement count once.</p>
<p>We compare the organisation, affected service and dates. A later report about the same event updates the original entry. Retailers with separate customer notices can have separate entries for a shared supplier breach. Listing totals can therefore exceed the number of attacks.</p>
<details class="explain"><summary>Review, conflicts and corrections</summary>
<p>A person reviews uncertain matches, possible exposures, outside submissions, merges, changes to the scoring rules and original research. The <a href="${origin}methodology/personal-harm">SafeSG harm score</a> estimates the potential consequences for one person in an affected group. We cite reports of actual harm separately.</p>
<p>Tell us if you have a connection to an organisation in your submission. Anyone with a conflict should step aside from reviewing that claim. The maintainers can request a separate check. A sponsor or source does not get to approve the outcome.</p>
<p><a href="#contribute">Request a correction</a> with the incident ID, public evidence and the specific fact in question. You can also email ${contact}, 01 Digital’s general inbox. Send only public material. Do not send personal data, leaked documents or confidential tips.</p>
<p>Where a correction changes a record, we keep the old edition available and give the reason and evidence in the new version. <a href="#releases">Compare editions →</a></p></details>`;

// The same mission and review terms appear in the first HTML response and the app.
export function aboutPage(downloads = true) {
  return `<div class="resource-page">
  <h1>About SafeSG</h1>
  <p>SafeSG is an open-source project documenting data breaches linked to Singapore. Our aim is to help anyone check what happened, understand who may be affected and decide what to do next.</p>
  <p>A regulator may publish findings years after a company warns customers. We connect those reports so you can see what people knew at the time and what changed.</p>
  <h2>How you can use SafeSG</h2>
  <dl class="metric-lines">
    <div><dt><a href="#notices">Check a notice</a></dt><dd>Find the service involved and see <a href="#guide">what you can do</a> if your information was exposed.</dd></div>
    <div><dt><a href="#newsroom">Cite an incident</a></dt><dd>Follow a claim to its source and give your editor a link to the version you used.</dd></div>
    <div><dt><a href="#research">Study the data</a></dt><dd>Download the data, reproduce a published finding or test a question of your own.</dd></div>
    <div><dt><a href="#contribute">Check one fact</a></dt><dd>Help verify a date or a figure with a public source. You can contribute without writing code or joining GitHub.</dd></div>
  </dl>
  <h2>What the register covers</h2>
  <p>We include confirmed or credibly reported incidents involving people in Singapore, a local service or a Singapore organisation. Some incidents never become public. Our <a href="#sources">sources and coverage</a> explain why the register cannot give a national total.</p>
  <h2>How we work</h2>
  <p>We check company notices, filings, reporting and regulatory decisions. Codex checks original sources and earlier cases before publishing confirmed incidents or corrections. A person reviews outside contributions and uncertain cases. You can <a href="#releases">compare saved editions</a> and see the evidence for each correction.</p>
  <p>Our <a href="#method">methodology</a> draws on <a href="https://verisframework.org/incident-desc.html">VERIS</a> to describe who did what, which systems were involved and what was affected. Its <a href="https://github.com/vz-risk/VCDB">Community Database</a> inspired our approach to contributions. SafeSG uses its own format.</p>
  <p>01 Digital supports SafeSG. We have no government affiliation.</p>
  <p><a href="https://github.com/omniwave-ai/safesg">Open-source code on GitHub</a> · <a href="#data">Open data and licences</a>${downloads ? ' · <a href="offline.html" download>Offline edition</a> · <a href="THIRD-PARTY.txt">Credits</a>' : ""}</p>
  </div>`;
}

export function newsroom(records, release, base = "") {
  const disclosures = records.filter((r) => r.disclosed).length;
  const occurred = records.filter((r) => r.occurred).length;
  const edition = esc(release.version);
  const example = records.find((r) => r.id === "SG-3225");
  return `<div class="resource-page">
  <h1>For journalists</h1>
  <p>Check a Singapore breach, trace a claim to the original source and cite the version you used.</p>
  <div class="resource-links"><a href="#register?days=0">Find an incident →</a><a href="#organisations">Check an organisation →</a></div>
  <h2>Which number can I report?</h2>
  <p>Of the ${records.length} listings through ${format(release.through)}, <a href="#data?basis=disclosure"><b>${disclosures}</b> use the first public report we could verify</a>. For the <a href="#data?basis=pdpc">other <b>${records.length - disclosures}</b></a>, we use the date the PDPC published its findings.</p>
  <p>Across both groups, we know <a href="#patterns?mode=occurred&amp;days=0">when <b>${occurred}</b> incidents began</a>. A disclosure can come years later.</p>
  <p>These figures cover selected public records. Several organisations can issue separate notices about the same supplier. The register cannot tell us how many breaches occurred nationally.</p>
  ${
    example
      ? `<aside class="example-box"><h2>Which figure covers Singapore?</h2>
  <p>In the <a href="${origin}releases/2026-12-16.14/incidents/SG-3225">2019 Love, Bonito record</a>, the company reported 4,474 people in Singapore. The PDPC counted 5,561 customers overall. Adding those numbers would count the Singapore group twice.</p>
  <p>Both figures come from the <a href="https://www.pdpc.gov.sg/assets/81ce50b8-f865-4160-a079-e92df41fe111#page=13">same decision, paragraphs 38–39 (PDF)</a>.</p>
  <a href="#register?days=0&amp;q=lovebonito">Compare the separate incidents →</a></aside>`
      : ""
  }
  <h2>How to cite a record</h2>
  <ol><li>Open an incident and choose <b>Evidence</b>. Check the organisation, date and unit against the source. Credit the original reporter or organisation for their findings.</li>
  <li>Choose <b>Cite</b> to copy the incident ID and a link to the saved edition. Keep that link with your story. The current record may change.</li>
  <li>For a chart, name the edition, filters and date used. Download the chart CSV from <a href="#patterns">Patterns</a> so an editor can check the calculation.</li></ol>
  ${datasetCitation(release)}
  <h2>Could another reporter check your figure?</h2>
  <p>Try finding the <a href="#organisations">2019 Love, Bonito case by organisation</a>. Save a citation and reopen it. If a figure is hard to trace, send us the record ID and the part you found unclear.</p>
  <h2>Sources and contacts</h2>
  <p><a href="#method">Methodology</a> · <a href="#research">Research files</a> · <a href="${base}disclosures.xml">Disclosure RSS</a> · <a href="${base}updates.xml">Updates RSS</a></p>
  <p>For a question, correction or a published use of our data, send the public URL and incident ID to ${contact}. This is 01 Digital’s general inbox. Keep confidential material out of email.</p>
  <p class="note">Research edition ${edition} · Original data and writing under <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. Third-party material is excluded.</p></div>`;
}

export function datasetCitation(release) {
  const url = origin + "releases/" + release.version + "/manifest.json";
  return `<details class="explain record-citation"><summary>Cite this dataset</summary><p class="citation-text">SafeSG contributors. Singapore breach register. Research edition ${esc(release.version)}, through ${format(release.through)}. <a href="${url}">${url}</a> · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.</p><button type="button" class="copy-record">Copy citation</button><span role="status"></span></details>`;
}

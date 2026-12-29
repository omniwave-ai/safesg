import { issueFeature } from "./pathways.js";

// Shared by the hosted timeline and its pre-rendered starter. Keep links
// out of the portable edition, which has no local collection pages.
export function homeReading() {
  return `<section class="sg-reading" aria-labelledby="reading-title">
    <div class="sg-reading-head">
      <h2 id="reading-title">Beyond the timeline</h2>
      <a href="/collections">Browse all collections <span aria-hidden="true">→</span></a>
    </div>
    <div class="sg-reading-cases">
      <div>
        <a class="sg-subject" href="/sectors/financial-services">Financial services</a>
        <h3><a data-reading-case href="/incidents/SG-3353">What was on a Manulife Singapore adviser’s lost drive?</a></h3>
        <p>The unencrypted drive held files on 104 people, including medical reports and insurance claims.</p>
      </div>
      <div>
        <a class="sg-subject" href="/topics/vendor-breaches">Third-party vendors</a>
        <h3><a data-reading-case href="/incidents/SG-0003">Who kept a copy of Koufu Eat’s app records?</a></h3>
        <p>A former provider retained a backup. Koufu said encrypted passwords were exposed and card data was unaffected.</p>
      </div>
      <div>
        <a class="sg-subject" href="/sectors/education">Education</a>
        <h3><a data-reading-case href="/incidents/SG-2027">Who did MOE notify after the Mobile Guardian portal breach?</a></h3>
        <p>MOE wrote to about 67,000 parents and 22,000 school staff. The number of records viewed remains unknown.</p>
      </div>
    </div>
    <div class="sg-reading-foot"><a href="/read">Full incident list</a><a href="/research">Research questions and downloads</a><a href="/methodology">How we verify reports</a></div>
  </section>${issueFeature()}`;
}

export function readerIntro(count, through) {
  return `<div class="sg-reader-intro">
    <h1>Singapore data breaches</h1>
    <p>Browse ${count} incidents recorded through ${through}, newest first. We use the public disclosure date where available and the PDPC publication date otherwise. Open a record to check the evidence and see when the incident happened.</p>
    <nav aria-label="Browse incident collections">
      <div><strong>By sector</strong><a href="/sectors/healthcare">Healthcare</a><a href="/sectors/financial-services">Financial services</a><a href="/sectors/education">Education</a></div>
      <div><strong>By topic</strong><a href="/topics/ransomware">Ransomware</a><a href="/topics/vendor-breaches">Third-party vendors</a><a href="/topics/pdpc-enforcement">PDPC enforcement</a></div>
      <div><strong>Explore</strong><a href="/year/2026">Incidents in 2026</a><a href="/collections">All collections</a><a href="/research">Research</a></div>
    </nav>
    <h2>Incident register</h2>
  </div>`;
}

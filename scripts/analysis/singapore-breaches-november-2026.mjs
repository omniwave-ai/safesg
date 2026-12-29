import { columns } from "../../src/patterns.js";
import { origin } from "../../src/pages.js";
export default `<figure>
<figcaption>First public reports in SafeSG, 2026</figcaption>
${columns([
  ["Jul", 2],
  ["Aug", 0],
  ["Sep", 3],
  ["Oct", 2],
  ["Nov", 12],
])}
<small>Source · <a href="${origin}releases/2026-12-29.2/incidents.csv">SafeSG edition 2026-12-29.2 (CSV)</a>. All sectors. A zero means we found no public reports that month.</small>
</figure>
<p>The one we could date involved <a href="${origin}incidents/SG-0014">Dementia Singapore</a>. We recorded 1 November as the incident date and 11 November as the first public report. The other 11 could have started that month or earlier.</p>
<p>A November incident can also appear in December’s figures. Take <a href="${origin}incidents/SG-0006">Atlas Kitchen</a>. Someone accessed diners’ order records on 27 and 28 November. The first public report we could verify appeared on 9 December.</p>
<h2>What does the 91× figure measure?</h2>
<p>For July and November 2026, <a href="https://www.crowdstrike.com/en-us/blog/rise-of-artex-how-security-leaders-must-respond/">CrowdStrike</a> counted something different. Its teams observed 91 times as many AI-assisted intrusions in November as in July.</p>
<p>A security team can spot an intruder before anyone’s data is exposed. A public report can come weeks later, if one appears at all. We can’t tell from these figures whether AI had anything to do with Singapore’s November spike.</p>
<h2>How many breaches do researchers see worldwide?</h2>
<p>Verizon’s investigators and partners documented <strong>22,625 confirmed breaches</strong> among 31,861 security incidents across 145 countries in its <a href="https://www.verizon.com/business/resources/T26a/reports/2026-dbir-data-breach-investigations-report.pdf">2026 report (PDF, table 3)</a>. Those cases span November 2024 to October 2025, a year before the spike we saw here.</p>
<p>The <a href="https://www.verizon.com/business/resources/Teaa/reports/2025-dbir-data-breach-investigations-report.pdf">previous report (PDF)</a> covered 12,195 confirmed breaches among 22,052 incidents across 139 countries. The sample changed. We can’t use the difference to calculate how fast breaches grew worldwide.</p>
<p>Switch from disclosures to incident dates in <a href="../patterns.html#patterns?mode=occurred&amp;days=0">SafeSG’s charts</a> and Atlas Kitchen moves into November. The 11 cases with unknown start dates drop out. That’s why we can say more incidents became public in November, but we can’t say more occurred.</p>
`;

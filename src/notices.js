import { guidanceList } from "./advisories.js";
import reviews from "../data/notices.json" with { type: "json" };
import { esc, format, shift, fourWeeks } from "./model.js";
import { brand, searchBox } from "./reading.js";
import { remainingNotice } from "./reader-copy.js";
import { timings } from "./claims.js";
export { reviews };
export const links = {
  csa: "https://www.csa.gov.sg/alerts-and-advisories/advisories/ad-2020-009/",
  helpline:
    "https://www.scamshield.gov.sg/check-for-scams/scamshield-helpline/",
  banks: "https://www.scamshield.gov.sg/bank-s-anti-scam-hotline/",
  police:
    "https://eservices1.police.gov.sg/phub/eservices/landingpage/police-report",
};
const link = (id, text) =>
  `<a href="${links[id]}" target="_blank" rel="noopener noreferrer">${text} ↗</a>`;
export function guidance(r) {
  const has = (...categories) =>
    categories.some((k) => r.information.includes(k));
  const steps = [];
  const exposure = r.profile.exposure;
  if (exposure === "Loss of access")
    return [
      "Check the provider’s service updates. Ask which records can be restored and whether you need to resubmit anything through its usual channel. Loss of access alone does not establish that anyone copied your data.",
    ];
  if (exposure === "Alteration")
    steps.push(
      "Check the affected record against a copy you trust. Request a correction through the organisation’s usual channel.",
    );
  if (
    exposure === "Possible exposure" ||
    exposure === "Unknown" ||
    !r.information.length
  )
    steps.push(
      "Ask the organisation which details, if any, were involved in your case. Check the original notice for changes.",
    );
  if (has("Password data"))
    steps.push(
      "If you used that password elsewhere, change it on each account now. Use a unique password and turn on two-factor authentication where available.",
    );
  else if (has("Account information"))
    steps.push(
      "Review recent sign-ins and turn on login alerts and two-factor authentication where available. Change your password if the account may be compromised.",
    );
  if (has("Bank details", "Financial data"))
    steps.push(
      "Check your statements for unfamiliar transactions. If you spot one, contact your bank immediately using its official app or published number.",
    );
  if (has("Identity documents"))
    steps.push(
      "A caller who knows your identification number may still be an impostor. Check the request with the organisation using a number you find independently.",
    );
  if (has("Health context", "Education", "Employment", "Images and video"))
    steps.push(
      "For sensitive records, contact the provider privately. Ask who could see them and whether access has been restricted. Keep identifying details out of public reports.",
    );
  if (
    !steps.length ||
    has(
      "Contact details",
      "Email addresses",
      "Orders and bookings",
      "Travel",
      "Vehicle data",
      "Location data",
    )
  ) {
    const detail = has("Travel")
      ? "your itinerary"
      : has("Vehicle data")
        ? "your vehicle number"
        : has("Orders and bookings")
          ? "an order"
          : has("Addresses")
            ? "your address"
            : "your personal details";
    steps.push(
      "Even if a message mentions " +
        detail +
        ", open the official app or website yourself. Avoid links in the message and keep one-time codes private.",
    );
  }
  return steps;
}
const help = `<p class="helplinks">Unsure about a message? ${link("helpline", "Call ScamShield at 1799")}. If you lost money or shared bank details with a scammer, ${link("banks", "call your bank immediately")} and ${link("police", "file a police report")}.</p>`;
const dimensions = {
  who: "Who may be affected",
  what: "Which information",
  action: "Steps to take",
  help: "Where to get help",
};
export function noticeStatus(r) {
  const n = reviews[r.id];
  return n ? n.stage : r.notified ? "Dated notice" : "Date unknown";
}
function helpLink(r, notice, cite) {
  const options = notice.sources
    .map((url) => r.sources.find((s) => s.url === url))
    .filter(Boolean);
  const preferred = notice.help?.includes("The Straits Times")
    ? options.find((s) => new URL(s.url).hostname === "www.straitstimes.com")
    : notice.help?.includes("FAQ")
      ? options.find((s) => s.url.includes("faq"))
      : null;
  const source =
    preferred ??
    options.find((s) => s.role === "Organisation notice") ??
    options[0];
  return source ? cite(source.url, "Notice") : "";
}
export function noticeInformation(r, cite) {
  const n = reviews[r.id];
  if (!n?.what) return "";
  return `<details class="notice-information"><summary>Which details were involved?</summary><p>${esc(n.what)}</p><div class="refs">${n.sources.map((url) => cite(url, "Information involved")).join("")}</div></details>`;
}
export function noticeDetail(r, cite, edition, advice) {
  // Use the edition day so a saved build reads the same offline.
  const day = r.disclosed || r.regulatory?.published;
  const historical = day && edition && day.slice(0,10) < shift(edition.slice(0,10),-365);
  const n = reviews[r.id];
  const who = remainingNotice(r, n?.who);
  const steps = guidance(r);
  const list = `<ul>${steps.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`;
  // The incident may have several notices. Choose from the sources for
  // this particular advice, so a later update can point to its own help page.
  const refs = n && (who || n.action || n.help) ? helpLink(r, n, cite) : "";
  const action = (!historical && n?.action) || advice;
  const other = [historical && n?.action, n?.help].filter(Boolean);
  const additional = !historical && advice && advice !== action && !steps.includes(advice)
    ? `<p>${esc(advice)}</p>` : "";
  return `<aside class="reader-action">
   <b>What you can do</b><p>${esc(action || steps[0])}${!historical && n?.action ? refs : ""} <a href="#guide">Breach guide →</a></p>
   ${other.length ? `<div class="notice-help">${historical ? "<b>Advice at the time</b>" : ""}${other.map((s,i)=>`<p>${esc(s)}${i===other.length-1 && (historical || !n.action) ? refs : ""}</p>`).join("")}</div>` : ""}
   ${historical ? "" : help}
   <details class="extra-steps"><summary>${who ? "Notice details and precautions" : "More precautions"}</summary>${who ? `<p><b>Who was notified or affected</b> · ${esc(who)}${!other.length && (historical || !n.action) ? refs : ""}</p>` : ""}${additional}${historical ? "" : list}<p>${link("csa", "CSA advice")}</p></details>
  </aside>`;
}
export function noticeData(records) {
  return records.map((r) => ({
    id: r.id,
    notified: r.notified,
    notice_source: r.citations.notified ?? null,
    review: reviews[r.id] ?? null,
    precautions: guidance(r),
  }));
}
const dateOf = (r) => r.disclosed?.slice(0, 10) || r.regulatory.published;
export function noticeAnalysis(records, through) {
  const recent = records.filter(
    (r) =>
      r.disclosed &&
      dateOf(r) >= shift(through, 1 - fourWeeks) &&
      dateOf(r) <= through,
  );
  const assessed = recent.filter((r) => reviews[r.id]);
  const dated = records.filter((r) => r.notified);
  const lag = timings(records, 1);
  return ` <h3>What the notices cover</h3>
 <p>We reviewed ${assessed.length} of ${recent.length} disclosures from ${format(shift(through, 1 - fourWeeks), false)} to ${format(through)}.</p>
 ${Object.entries(dimensions)
   .map(([key, label]) => {
     const rows = assessed.filter((r) => reviews[r.id][key]);
     return `<details class="quality"><summary><span>${label}</span><span class="rail"><i style="width:${(100 * rows.length) / Math.max(assessed.length, 1)}%"></i></span><b>${rows.length} / ${assessed.length}</b></summary>${rows.length ? rows.map((r) => `<p><a href="#${r.id}?from=research">${esc(r.organisation)}</a> · ${esc(reviews[r.id][key])}</p>`).join("") : "<p>No verified examples.</p>"}</details>`;
   })
   .join("")}
 <details class="explain"><summary>How we counted</summary><p>We count each entry once per question. Steps and help include SafeSG suggestions. A gap in our records cannot tell us what people received privately. <a href="https://breaches.01-digital.com/reports/2026-12-19-notices">See the four-week review →</a></p></details>
 <h3>When did contact begin?</h3>
 <p>${dated.length} of ${records.length} incidents have a verified date for individual notices. ${lag.measured.length ? `For the ${lag.measured.length} with a comparable detection date, the median gap was ${lag.median} calendar days.` : ""} <a href="#patterns?days=0&amp;interval=1">Explore the dates →</a></p>
`;
}
export function noticeLabel(r) {
  const stage = reviews[r.id]?.stage;
  if (r.notified) return "First notice · " + format(r.notified);
  return stage || "Incident details";
}

export function originalNotice(r) {
  const review = reviews[r.id];
  // Only link a first-party source explicitly cited for this notice.
  const direct = r.sources?.find(s => ["Organisation notice","Issuer filing"].includes(s.role) &&
    (review?.sources.includes(s.url) || r.citations?.notified === s.url));
  return direct ? `<a class="notice-original" href="${esc(direct.url)}" target="_blank" rel="noopener noreferrer">${direct.role === "Issuer filing" ? "Original filing" : "Original statement"} ↗</a>` : "";
}
function noticeRow(r) {
  return `<div class="notice-entry"><a class="notice-row" href="#${r.id}?from=notices">${brand(r)}<span><b>${esc(r.organisation)}</b><small>${r.disclosed ? "Disclosed" : "PDPC"} ${format(dateOf(r))}</small></span><span>${esc(noticeLabel(r))} →</span></a>${originalNotice(r)}</div>`;
}
export function noticesPage(records) {
  const showcase = records
    .filter((r) => reviews[r.id] || r.notified)
    .sort(
      (a, b) =>
        (b.disclosed || dateOf(b)).localeCompare(a.disclosed || dateOf(a)) ||
        a.id.localeCompare(b.id),
    );
  return `<div class="notice-page"><h1>Advice &amp; notices</h1>
 <div class="filter-row notice-search">${searchBox("notice-finder", "by organisation, service or incident ID")}</div>
 ${help}
 <div id="notice-matches" aria-live="polite"></div>
 <div id="notice-browser">
 ${guidanceList(undefined,"customer")}
 <h2>Incident notices</h2>
 ${showcase.map(noticeRow).join("")}${guidanceList(undefined,"technical")}</div></div>`;
}

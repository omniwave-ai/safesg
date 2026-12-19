import { guidanceList } from "./advisories.js";
import reviews from "../data/notices.json" with { type: "json" };
import { esc, format, shift, fourWeeks } from "./model.js";
import { brand, searchBox } from "./reading.js";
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
export function noticeDetail(r, cite) {
  const n = reviews[r.id];
  const latest = r.updates
    .filter((u) => r.disclosed && u.date > r.disclosed.slice(0, 10))
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  const dates = [
    ["Detected", r.discovered, r.citations.discovered],
    ["Public disclosure", r.disclosed, r.citations.disclosed],
    ["Individual notice", r.notified, r.citations.notified],
  ];
  return `<section class="reader"><h2>If this affects you</h2>
 ${latest ? `<p class="reader-update"><b>${format(latest.date, false)} update</b> · ${esc(latest.text)}${cite(latest.source, "Latest update")}</p>` : ""}
 ${n ? `<p><b>${esc(n.stage)}</b>${latest ? "" : " · " + esc(n.who || "The affected group is unclear.")}</p>${n.action || n.help ? '<p class="note">SafeSG guidance based on public sources</p>' : ""}${n.action ? `<p>${esc(n.action)}</p>` : ""}${n.help ? "<p>" + esc(n.help) + "</p>" : ""}<div class="refs">Reviewed ${format(n.reviewed)} ${n.sources.map((url) => cite(url, "Notice review")).join(" ")}</div>` : ""}
 <div class="steps"><b>SafeSG precautions</b><ul>${guidance(r)
   .map((x) => `<li>${esc(x)}</li>`)
   .join("")}</ul></div>
 ${help}
 <p class="note">SafeSG cannot check your personal details. <a href="#guide">Read the breach guide</a> · ${link("csa", "Read CSA’s advice")}</p></section>
 <section class="notice-evidence"><h2>When were people told?</h2>
 <div class="notice-dates">${dates.map(([name, date, url]) => `<div>${name}<strong>${date ? format(date) : "Unknown"}</strong>${url ? cite(url, name) : ""}</div>`).join("")}</div>
 <p class="note">${r.notified ? "This date covers the first documented group. Delivery to everyone is unverified." : n?.stage === "Contact confirmed" ? "Contact was confirmed, but the date remains unknown." : "No individual notice date is verified here. People may still have been contacted."}</p>
 ${
   n
     ? `<details><summary>What SafeSG recorded</summary>${Object.entries(
         dimensions,
       )
         .map(
           ([key, name]) =>
             `<p><b>${name}</b><br>${esc(n[key] || "Not established in the reviewed material.")}</p>`,
         )
         .join("")}</details>`
     : ""
 }
 <a class="notice-more" href="#notices">Compare notices and find help →</a></section>`;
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
export function noticesPage(records, through) {
  const recent = records.filter(
    (r) =>
      r.disclosed &&
      dateOf(r) >= shift(through, 1 - fourWeeks) &&
      dateOf(r) <= through,
  );
  const assessed = recent.filter((r) => reviews[r.id]);
  const dated = records.filter((r) => r.notified);
  const lag = timings(records, 1);
  const showcase = records
    .filter((r) => reviews[r.id] || r.notified)
    .sort(
      (a, b) =>
        (b.disclosed || dateOf(b)).localeCompare(a.disclosed || dateOf(a)) ||
        a.id.localeCompare(b.id),
    );
  return `<div class="notice-page"><h1>Advice &amp; notices</h1>
 <p class=lead>Find out what a company reported and what you can do.</p>
 <div class="filter-row notice-search">${searchBox("notice-finder", "all incidents by company or ID")}</div><div id="notice-matches" aria-live="polite"></div>${help}
 ${guidanceList()}
 <h2>What can you find in SafeSG’s entries?</h2>
 <p>We reviewed ${assessed.length} of ${recent.length} disclosures from ${format(shift(through, 1 - fourWeeks), false)} to ${format(through)}.</p>
 ${Object.entries(dimensions)
   .map(([key, label]) => {
     const rows = assessed.filter((r) => reviews[r.id][key]);
     return `<details class="quality"><summary><span>${label}</span><span class="rail"><i style="width:${(100 * rows.length) / Math.max(assessed.length, 1)}%"></i></span><b>${rows.length} / ${assessed.length}</b></summary>${rows.length ? rows.map((r) => `<p><a href="#${r.id}?from=notices">${esc(r.organisation)}</a> · ${esc(reviews[r.id][key])}</p>`).join("") : "<p>No verified examples.</p>"}</details>`;
   })
   .join("")}
 <details class="explain"><summary>How we counted</summary><p>We count each entry once per question. Steps and help include SafeSG suggestions. A gap in our records cannot tell us what people received privately. <a href="https://breaches.01-digital.com/reports/2026-12-19-notices">See the four-week review →</a></p></details>
 <h2>When did contact begin?</h2>
 <p>${dated.length} of ${records.length} incidents have a verified date for individual notices. ${lag.measured.length ? `For the ${lag.measured.length} with a comparable detection date, the median gap was ${lag.median} calendar days.` : ""} <a href="#patterns?days=0&amp;interval=1">Explore the dates →</a></p>
 ${showcase.map((r) => `<a class="notice-row" href="#${r.id}?from=notices">${brand(r)}<span><b>${esc(r.organisation)}</b><small>${r.disclosed ? "Disclosed" : "PDPC"} ${format(dateOf(r))} · ${esc(noticeStatus(r))}</small></span><span>${r.notified ? "First notice · " + format(r.notified) : "Notice date unknown"} →</span></a>`).join("")}</div>`;
}

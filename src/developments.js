import { esc, format, listingDate } from "./model.js";
import { editorial, headline } from "./newsroom.js";
import { timings } from "./claims.js";
import { brand } from "./reading.js";

const newest = (a, b) =>
  b.date.localeCompare(a.date) || a.r.id.localeCompare(b.r.id);
export function changes(r) {
  const e = editorial(r),
    first = listingDate(r);
  const counts = new Map();
  const events = (r.updates || []).flatMap((u) => {
    const entry = e.developments?.[u.date];
    const index = counts.get(u.date) || 0;
    counts.set(u.date, index + 1);
    const item = Array.isArray(entry) ? entry[index] : entry;
    if (!item?.title || !u.source || !first || u.date <= first) return [];
    return [
      {
        r,
        date: u.date,
        source: u.source,
        kind: item.kind,
        title: item.title,
        body: item.body || u.text,
      },
    ];
  });
  const pdpc = r.regulatory;
  if (e.decision && pdpc?.published > first) {
    events.push({
      r,
      date: pdpc.published,
      source: pdpc.publication_url,
      kind: "PDPC outcome",
      title: e.decision,
      body: headline(r),
      decision: true,
    });
  }
  return events.sort(newest);
}
export function developments(rows, hosted, library, starter = false) {
  const sources = new Set();
  const news = rows
    .flatMap(changes)
    .sort(newest)
    .filter((u) => {
      if (!u.decision) return true;
      if (sources.has(u.source)) return false;
      sources.add(u.source);
      return true;
    });
  if (!news.length) return "";
  const href = (r) => (hosted ? "/incidents/" + r.id : "#" + r.id);
  const latest = news[0];
  const groups = new Map();
  for (const u of news) {
    const year = u.date.slice(0, 4);
    if (!groups.has(year)) groups.set(year, []);
    groups.get(year).push(u);
  }
  const roll = Array.from(groups, ([year, items], i) => {
    const list = items
      .map(
        ({ r, date, title, body, kind, source }) =>
          `<article class="dispatch">${brand(r, { library })}<div><div class="dateline">${format(date)} <b>${esc(kind)}</b></div><h2><a href="${href(r)}">${esc(title)}</a></h2><p>${esc(body)}</p><div class="trail">${r.disclosed ? "First disclosed" : "PDPC publication"} ${format(listingDate(r))} <a href="${esc(source)}" target="_blank" rel="noopener noreferrer">Source ↗</a></div></div></article>`,
      )
      .join("");
    return i
      ? `<details class="older-news"><summary>${year} · ${items.length} ${items.length === 1 ? "development" : "developments"}</summary>${list}</details>`
      : list;
  }).join("");
  const label = `Updates <span>${news.length}</span>`;
  const teaser = `<a class="top-update" href="${href(latest.r)}"><b>Update · ${format(latest.date)}</b><span>${esc(latest.title)} →</span></a>`;
  if (starter)
    return `<section class="bulletin"><details class="static-feed"><summary>Latest reports &nbsp; &nbsp; ${label}</summary>${roll}</details>${teaser}</section>`;
  return `<section class="bulletin">
 <div class="desk-switch"><button type="button" aria-pressed="true" data-feed="new">Latest reports</button><button type="button" data-feed="updates" aria-pressed="false">${label}</button></div>
 ${teaser}
 <div class="news-roll" hidden><p>Follow-ups to earlier reports</p>${roll}</div></section>`;
}
export function followup(r, cite) {
  const items = changes(r);
  if (!items.length) return "";
  const line = (u) =>
    `<p>${esc(u.decision ? u.title : u.body)}${cite(u.source, "Update")}</p>`;
  return `<section class="latest-change"><div class="dateline"><b>What changed</b> ${format(items[0].date)}</div>${line(items[0])}${
    items.length > 1
      ? `<details><summary>Earlier developments</summary>${items
          .slice(1)
          .map((u) => `<b>${format(u.date)}</b>${line(u)}`)
          .join("")}</details>`
      : ""
  }</section>`;
}
export function profileSummary(rows) {
  const overview = rows.map((r) => editorial(r).overview).find(Boolean);
  const title = (r) => esc(editorial(r).topic || r.category);
  const outcome = (r) =>
    r.regulatory
      ? `<a href="${esc(r.regulatory.publication_url)}" target="_blank" rel="noopener noreferrer">${editorial(r).fineForOrganisation ? "S$" + r.regulatory.penalty_sgd.toLocaleString("en-SG") + " fine" : esc(r.regulatory.outcome)} ↗</a>`
      : "None recorded";
  const times = new Map(timings(rows, 1).measured.map((x) => [x.id, x.days]));
  const gap = (r) =>
    !times.has(r.id)
      ? "Unknown"
      : times.get(r.id) === 0
        ? "Same day"
        : times.get(r.id) + " day" + (times.get(r.id) === 1 ? "" : "s");
  const note = rows
    .map((r) => editorial(r).noticeNote)
    .filter(Boolean)
    .join(" ");
  const jump = (r) => `<a href="#case-${r.id}">${title(r)} ↓</a>`;
  const idate = (d) => (d ? format(d) : "Date unknown");
  const recent = rows
    .flatMap(changes)
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  return `<section class="profile-overview">
 ${overview ? `<p class="overview-copy">${esc(overview)}</p>` : ""}
 ${recent ? `<a class="top-update" href="#case-${recent.r.id}"><b>${format(recent.date)} · Update</b><span>${esc(recent.title)} ↓</span></a>` : ""}
 ${
   rows.some((r) => r.notified) || times.size
     ? `<h2>When people were told</h2>
 <p class="trail">Calendar days from discovery to the first individual notices.</p>
 <div class="response-table"><div class="response-head"><span>Incident</span><span>Discovered</span><span>First notices</span><span>Time to notify</span><span>PDPC outcome</span></div>
 ${rows.map((r) => `<div class="response-row">${jump(r)}<span data-label="Discovered">${idate(r.discovered)}</span><span data-label="First notices">${idate(r.notified)}</span><strong data-label="Time to notify">${gap(r)}</strong><span data-label="PDPC outcome">${outcome(r)}</span></div>`).join("")}</div>
 <p class="trail">${esc(note)} ${rows.length !== times.size ? "Where dates are missing, SafeSG cannot calculate the time to notify." : ""}</p>`
     : `<h2>Disclosures and PDPC findings</h2><p class="trail">Dates for individual notices are unavailable.</p>
 <div class="response-table findings"><div class="response-head"><span>Incident</span><span>First disclosure</span><span>PDPC publication</span><span>Outcome</span></div>
 ${rows.map((r) => `<div class="response-row">${jump(r)}<span data-label="First disclosure">${idate(r.disclosed)}</span><span data-label="PDPC publication">${r.regulatory ? idate(r.regulatory.published) : "None recorded"}</span><span data-label="Outcome">${outcome(r)}</span></div>`).join("")}</div>`
 }
 <h2 class="history-label">Incident history</h2></section>`;
}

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

  const href = (r) => (hosted ? "/incidents/" + r.id : "#" + r.id);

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
          `<article class="dispatch" data-id="${r.id}">${brand(r, { library })}<div><div class="dateline">${format(date)} <b>${esc(kind)}</b></div><h2><a href="${href(r)}">${esc(title)}</a></h2><p>${esc(body)}</p><div class="trail">${r.disclosed ? "First disclosed" : "PDPC publication"} ${format(listingDate(r))} <a href="${esc(source)}" target="_blank" rel="noopener noreferrer">Source ↗</a></div></div></article>`,
      )
      .join("");
    return i
      ? `<details class="older-news" data-year="${year}"><summary>${year} · ${items.length} ${items.length === 1 ? "development" : "developments"}</summary>${list}</details>`
      : list;
  }).join("");
  if (!news.length) return "";
  if (starter)
    return `<section class="bulletin"><details class="static-feed"><summary>Latest reports &nbsp; &nbsp; Follow-ups</summary>${roll}</details></section>`;
  return `<section class="bulletin">
 <div class="desk-switch"><button type="button" aria-pressed="true" data-feed="new">Latest reports</button><button type="button" data-feed="updates" aria-pressed="false">Follow-ups</button></div>
 <div class="news-roll" hidden>
 <input type="search" class="follow-search" aria-label="Search follow-ups" placeholder="Search follow-ups" maxlength="180">
 <p class="follow-count" role="status"></p>${roll}</div></section>`;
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
      : "—";
  const times = new Map(timings(rows, 1).measured.map((x) => [x.id, x.days]));
  const gap = (r) =>
    !times.has(r.id)
      ? "—"
      : times.get(r.id) === 0
        ? "Same day"
        : times.get(r.id) + " day" + (times.get(r.id) === 1 ? "" : "s");
  const note = rows
    .map((r) => editorial(r).noticeNote)
    .filter(Boolean)
    .join(" ");
  const jump = (r) => `<a href="#case-${r.id}">${title(r)} ↓</a>`;
  const idate = (d) => (d ? format(d) : "—");
  const recent = rows
    .flatMap(changes)
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  if (rows.length === 1) {
    const r = rows[0];
    const timing = r.notified ? `<p>First notices · ${format(r.notified)}${times.has(r.id) ? " · " + gap(r) + (times.get(r.id) ? " after discovery" : " as discovery") : ""}</p>` : "";
    return (overview ? `<p class="overview-copy">${esc(overview)}</p>` : "") + timing + (note ? `<p>${esc(note)}</p>` : "");
  }
  return `<section class="profile-overview">
 ${overview ? `<p class="overview-copy">${esc(overview)}</p>` : ""}
 ${recent ? `<a class="top-update" href="#case-${recent.r.id}"><b>${format(recent.date)} · Update</b><span>${esc(recent.title)} ↓</span></a>` : ""}
 ${
   rows.some((r) => r.notified) || times.size
     ? `<h2>When people were told</h2>
 <p class="trail">Calendar days from discovery to the first individual notices. A dash means no public information is recorded.</p>
 <div class="response-table"><div class="response-head"><span>Incident</span><span>Discovered</span><span>First notices</span><span>Time to notify</span><span>PDPC outcome</span></div>
 ${rows.map((r) => `<div class="response-row">${jump(r)}<span data-label="Discovered">${idate(r.discovered)}</span><span data-label="First notices">${idate(r.notified)}</span><strong data-label="Time to notify">${gap(r)}</strong><span data-label="PDPC outcome">${outcome(r)}</span></div>`).join("")}</div>
 ${note ? `<p class="trail">${esc(note)}</p>` : ""}`
     : `<h2>Disclosures and PDPC findings</h2><p class="trail">A dash means no public information is recorded.</p>
 <div class="response-table findings"><div class="response-head"><span>Incident</span><span>First disclosure</span><span>PDPC publication</span><span>Outcome</span></div>
 ${rows.map((r) => `<div class="response-row">${jump(r)}<span data-label="First disclosure">${idate(r.disclosed)}</span><span data-label="PDPC publication">${r.regulatory ? idate(r.regulatory.published) : "—"}</span><span data-label="Outcome">${outcome(r)}</span></div>`).join("")}</div>`
 }
 <h2 class="history-label">Incident history</h2></section>`;
}

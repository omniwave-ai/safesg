import { esc, impact, format } from "./model.js";
import { recordCitation, editionIncident } from "./record-citation.js";
import { canonicalIncident, origin } from "./pages.js";

export const snapshotPath =
  /^\/releases\/(\d{4}-\d{2}-\d{2}\.[1-9]\d*)\/incidents\/(SG-\d{4,})(\.json)?$/;
export function snapshotHTML(r, version, assessment) {
  const reference = (url) => {
    const n = r.sources.findIndex((s) => s.url === url);
    return n < 0
      ? ""
      : ` <a href="#source-${n + 1}" aria-label="Source ${n + 1}">[${n + 1}]</a>`;
  };
  const dates = [
    ["Incident", r.occurred, r.citations?.occurred],
    ["Detected", r.discovered, r.citations?.discovered],
    ["People notified", r.notified, r.citations?.notified],
    ["Public disclosure", r.disclosed, r.citations?.disclosed],
    [
      "PDPC notified",
      r.regulatory?.notified_pdpc,
      r.citations?.notified_pdpc ?? r.regulatory?.publication_url,
    ],
    [
      "PDPC publication",
      r.regulatory?.published,
      r.regulatory?.publication_url,
    ],
  ].filter(([, day]) => day);
  const figures = [
    ...(r.impact ? [{ ...r.impact, source: r.citations?.impact }] : []),
    ...(r.figures || []),
  ];
  const url = editionIncident(r, version);
  const supplement = origin + "releases/" + version + "/";
  const safeLink = (link, label) =>
    /^https:\/\//i.test(link)
      ? `<a href="${esc(link)}" rel="noreferrer">${esc(label)}</a>`
      : esc(label);
  return `<!doctype html><html lang="en-SG"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${esc(r.organisation)} · ${r.id} · ${version} · SafeSG</title><meta name="robots" content="noindex">
  <link rel="canonical" href="${url}"><link rel="stylesheet" href="/style.css">
  <header><div class="top wrap archive-nav"><a href="/" class="logo"><svg aria-hidden="true" width="26" height="26" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><path fill="#b32c1b" d="M0 0H96V96H0Z"/><path fill="white" d="M78 15H34L15 34V55H63V66H15V81H62L81 62V40H33V30H78Z"/></svg>SafeSG</a><a href="/releases">Dataset releases →</a></div></header><main class="wrap"><article class="snapshot">
  <a class="details-link" href="${canonicalIncident(r)}">← Current SafeSG record</a>
  <span class="edition-tag">Saved edition ${version} · ${r.id} · ${esc(r.status)}</span>
  <p class="snapshot-org">${esc(r.organisation)}</p><h1>${esc(r.title)}</h1>
  <p>${esc(r.summary)}</p>
  ${recordCitation(r, version, true)}
  ${
    assessment
      ? `<section id="harm"><h2>Potential harm to one person</h2>
   ${assessment.groups.length ? `<ul>${assessment.groups.map((g) => `<li>${esc(g.group)} · ${g.score == null ? esc(g.missing_reason) : `<strong>${esc(g.band)}</strong>`} ${g.sources.map(reference).join(" ")}</li>`).join("")}</ul>` : "<p>SafeSG did not publish a rating for this record in this edition.</p>"}
   <details class="explain"><summary>Scores and research files</summary><dl class="metric-lines">${assessment.groups.filter(g=>g.score!=null).map(g=>`<div><dt>${esc(g.group)}</dt><dd>${esc(g.score)}/100</dd></div>`).join("")}</dl><p class="note">SafeSG method v${esc(assessment.method_version)} · Edition compiled ${format(assessment.edition_compiled)}</p>
   <div class="resource-links"><a href="${supplement}harm.csv">Ratings CSV</a><a href="${supplement}harm.json">Ratings JSON</a><a href="${supplement}harm-manifest.json">Ratings checksums</a></div></details></section>`
      : ""
  }
  <h2>Dates in this edition</h2><dl class="metric-lines">${dates.map(([label, day, source]) => `<div><dt>${label}</dt><dd>${format(day)}${day.includes("T") ? " · " + esc(day.slice(11, 16)) + " SGT" : ""}${reference(source)}</dd></div>`).join("")}</dl>
  ${!r.disclosed ? "<p>Public disclosure date unknown. The listing uses the PDPC publication date.</p>" : ""}
  ${figures.length ? `<h2>Reported figures</h2><ul>${figures.map((f) => `<li>${f.label ? esc(f.label) + " · " : ""}${esc(impact({ impact: f }))}${f.scope && f.scope !== "Unknown" ? " · " + esc(f.scope) : ""}${reference(f.source)}</li>`).join("")}</ul>` : ""}
  ${r.geography?.basis ? `<p>${esc(r.geography.basis)}${reference(r.geography.source)}</p>` : ""}
  ${r.updates?.length ? `<h2>Updates</h2>${r.updates.map((u) => `<p>${format(u.date)} · ${esc(u.text)}${reference(u.source)}</p>`).join("")}` : ""}
  <h2>Sources</h2><ol>${r.sources.map((s, i) => `<li id="source-${i + 1}">${safeLink(s.url, s.publisher)} · ${s.published ? (s.date_basis ? "Updated " : "") + format(s.published) : "Publication date unknown"}${s.scope ? "<br>" + esc(s.scope) : ""}</li>`).join("")}</ol>
  <div class="resource-links"><a href="${url}.json">Record JSON</a><a href="${origin}releases/${version}/manifest.json">Edition checksums</a><a href="/methodology">Current methodology</a></div>
  <details class="explain"><summary>All fields as published</summary><pre>${esc(JSON.stringify(r, null, 2))}</pre></details>
  </article></main><script src="/citation-copy.js" defer></script></html>`;
}

export async function snapshotResponse(request, assets, match) {
  const [, version, id, json] = match;
  const headers = {
    "X-Content-Type-Options": "nosniff",
    "X-Robots-Tag": "noindex",
    "Referrer-Policy": "no-referrer",
  };
  if (!["GET", "HEAD"].includes(request.method))
    return new Response(null, {
      status: 405,
      headers: { ...headers, Allow: "GET, HEAD" },
    });
  const link = new URL("/releases/by-id/" + id + ".json", request.url);
  const result = await assets.fetch(new Request(link));
  const missing = () => new Response(null, { status: 404, headers });
  if (!result.ok)
    return result.status === 404
      ? missing()
      : new Response(null, { status: 502, headers });
  const data = await result.json();
  if (!Object.hasOwn(data.editions, version)) return missing();
  const r = data.variants[data.editions[version]];
  if (r?.id !== id) return missing();
  const point = data.assessments?.[version];
  const rating = point && data.ratings?.[point.index];
  if (
    point &&
    (!Array.isArray(rating?.groups) ||
      rating.groups.some((g) => g.incident_id !== id))
  )
    return missing();
  const assessment = point
    ? { edition_compiled: point.edition_compiled, ...rating }
    : undefined;
  const body = json
    ? JSON.stringify({ edition: version, record: r, assessment })
    : snapshotHTML(r, version, assessment);
  return new Response(request.method === "HEAD" ? null : body, {
    headers: {
      ...headers,
      "Content-Type":
        (json ? "application/json" : "text/html") + "; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
      "Content-Security-Policy":
        "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
    },
  });
}

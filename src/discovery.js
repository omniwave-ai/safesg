// A private early look between verification runs. Never fetch a URL from a feed.
import extraTerms from "../collectors/news-terms.json" with { type: "json" };
const additional = new RegExp(extraTerms.join("|"), "i");
// Keep authority observations in the private inbox and out of the news benchmark.
const authorities = {
  official_imda: [
    "https://www.imda.gov.sg/sitemap.xml",
    /^\/resources\/press-releases-factsheets-and-speeches\/(?:20\d{2}\/)?[a-z0-9-]+\/?$/,
  ],
  official_pdpc: [
    "https://www.pdpc.gov.sg/sitemap.xml",
    /^\/media-events\/[a-z0-9-]+\/?$/,
  ],
  official_mddi: [
    "https://www.mddi.gov.sg/sitemap.xml",
    /^\/newsroom\/[\w'()-]+\/?$/,
  ],
  official_moh: [
    "https://www.moh.gov.sg/sitemap.xml",
    /^\/newsroom\/[\w'()-]+\/?$/,
  ],
  official_moe: [
    "https://www.moe.gov.sg/sitemap.xml",
    /^\/news\/(?:press-releases|parliamentary-replies)\/[\w-]+$/,
  ],
  official_hsa: [
    "https://www.hsa.gov.sg/sitemap.xml",
    /^\/announcements\/[a-z0-9-]+\/?$/,
  ],
  official_csa: [
    "https://www.csa.gov.sg/sitemap.xml",
    /^\/news-events\/(?:press-releases|news-articles)\/[\w-]+\/?$/,
  ],
  official_spf: [
    "https://www.police.gov.sg/Media-Hub/News",
    /^\/media-hub\/news\/20\d\d\/\d\d\/[\w-]+$/,
  ],
};
export const feeds = {
  ...Object.fromEntries(
    Object.entries(authorities).map(([k, [url]]) => [k, url]),
  ),
  cna: "https://www.channelnewsasia.com/api/v1/rss-outbound-feed?_format=xml&category=10416",
  cna_topic: "https://www.channelnewsasia.com/topic/data-breach",
  straits_times: "https://www.straitstimes.com/news/singapore/rss.xml",
  business_times: "https://www.businesstimes.com.sg/rss/singapore",
  st_business: "https://www.straitstimes.com/news/business/rss.xml",
  bt_tech: "https://www.businesstimes.com.sg/rss/startups-tech",
  bt_companies: "https://www.businesstimes.com.sg/rss/companies-markets",
  zaobao: "https://www.zaobao.com.sg/news/singapore",
  zaobao_finance: "https://www.zaobao.com.sg/finance/singapore",
  asiaone: "https://www.asiaone.com/singapore",
  mothership: "https://mothership.sg/feed/",
  ms_news: "https://mustsharenews.com/feed/",
  ms_news_search: "https://mustsharenews.com/?s=data+breach&feed=rss2",
  independent: "https://theindependent.sg/feed.xml",
  sgkopitiam: "https://sgkopitiam.com/feed.xml",
};
const patterns = {
  ...Object.fromEntries(
    Object.entries(authorities).map(([k, [, path]]) => [k, path]),
  ),
  st_business: /^\/business\/(?:[a-z0-9-]+\/)?[a-z0-9-]+$/,
  bt_tech: /^\/startups-tech\/technology\/[a-z0-9-]+$/,
  cna: /^\/singapore\/[\w-]+-\d+$/,
  straits_times: /^\/(?:singapore|tech)\/[\w/-]+$/,
  business_times:
    /^\/(?:singapore\/(?:(?:economy-policy|smes)\/)?|companies-markets\/(?:(?:banking-finance|capital-markets-currencies|consumer-healthcare|energy-commodities|reits-property|telcos-media-tech|transport-logistics)\/)?)[a-z0-9][a-z0-9-]*$/,
  zaobao: /^\/news\/singapore\/story20\d{6}-\d{5,10}$/,
  zaobao_finance: /^\/finance\/singapore\/story20\d{6}-\d{5,10}$/,
  asiaone: /^\/singapore\/[a-z0-9][a-z0-9-]*$/,
  mothership: /^\/20\d\d\/\d\d\/[\w-]+\/?$/,
  ms_news: /^\/[\w-]+\/?$/,
  independent: /^\/[\w-]+\/?$/,
  sgkopitiam: /^\/[a-z0-9]+(?:-[a-z0-9]+)+\/?$/,
};
const relevant =
  /\bbreach expos(?:ed|es)\b|data (?:breach|security|leak|theft|expos|stolen|compromis|accessed)|cyber ?(?:attack|security incident|incident|breach)|personal (?:data|information(?! sessions?\b))|passport (?:data|details)|ransomware|unauthori[sz]ed (?:access|disclosure)|customer (?:information|details)/i;
const chinese =
  /(?:资料|个资|数据|个人信息|账户|系统|网络|网站|服务器|数据库).{0,14}(?:外泄|泄漏|泄露|被盗|遭窃|遭入侵|被入侵|被窃|被黑|遭攻击|遭骇|被非法访问|被接触|遭网络入侵)|(?:泄露|泄漏|盗取|窃取).{0,12}(?:资料|个资|数据|个人信息)|(?:网安|网络安全)(?:事故|事件)|网络攻击|遭网络入侵|勒索软件|黑客入侵/;
const unbox = (s) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .trim();
const encoder = new TextEncoder();
async function digest(s) {
  const hash = await crypto.subtle.digest("SHA-256", encoder.encode(s));
  return Array.from(new Uint8Array(hash), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
}
// Only retain links and visible headline text. No page script or image URL is used.
function sectionLinks(text) {
  const links = [];
  const markup = text.replace(
    /<!--[\s\S]*?-->|<(script|style|template|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,
    "",
  );
  for (const match of markup.matchAll(
    /<a(\s[^<>]{1,1800})>([\s\S]{0,1800}?)<\/a\s*>/gi,
  )) {
    const attrs = new Map();
    for (const [, name, value] of match[1].matchAll(
      /\s+([\w:-]+)\s*=\s*("[^"]*"|'[^']*')/g,
    ))
      attrs.set(name.toLowerCase(), value.slice(1, -1));
    const href = attrs.get("href");
    if (!href) continue;
    const title =
      match[2].replace(/<[^>]*>/g, "").trim() || attrs.get("aria-label");
    if (title) links.push([href, title]);
    if (links.length >= 1000) break;
  }
  return links;
}
export async function parseLinks(key, text) {
  if (!Object.hasOwn(feeds, key)) throw Error("Unknown source");
  const base = new URL(feeds[key]);
  const kind =
    {
      cna_topic: "cna",
      ms_news_search: "ms_news",
      bt_companies: "business_times",
    }[key] ?? key;
  const official = Object.hasOwn(authorities, key);
  const sitemap = official && key !== "official_spf";
  const section = [
    "official_spf",
    "zaobao",
    "zaobao_finance",
    "asiaone",
  ].includes(key);
  const host = key === "independent" ? "theindependent.sg" : base.host;
  if (!section && key !== "cna_topic" && /<!DOCTYPE|<!ENTITY/i.test(text))
    throw Error("Unexpected XML");
  const candidates = section
    ? sectionLinks(text)
    : key === "cna_topic"
      ? Array.from(
          text.matchAll(/<a\s[^>]*?href=["']([^"']+)["'][^>]*>/gi),
          (m) => [m[1], ""],
        )
      : sitemap || key === "mothership"
        ? Array.from(text.matchAll(/<loc>([^<]+)<\/loc>/gi), (m) => [m[1], ""])
        : Array.from(
            text.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi),
            (m) => [
              m[1].match(/<link>([\s\S]*?)<\/link>/i)?.[1] || "",
              m[1].match(/<title>([\s\S]*?)<\/title>/i)?.[1] || "",
            ],
          );
  let recognized = 0;
  const entries = new Map();
  for (const [href, raw] of candidates.slice(0, sitemap ? 20000 : 1000)) {
    // Undated headlines can be private leads. Only the verified article can date a case.
    if (href.length > 700 || !href || /[\x00-\x1f\\]/.test(href)) continue;
    const target = unbox(href);
    if (
      !/^(?:https:\/\/|\/(?!\/))/.test(target) ||
      /\s|%|\/\.{1,2}(?:\/|$)/.test(target.split(/[?#]/, 1)[0])
    )
      continue;
    let u;
    try {
      u = new URL(target, base);
    } catch {
      continue;
    }
    if (
      u.protocol !== "https:" ||
      u.host !== host ||
      u.username ||
      u.password ||
      u.pathname.includes("//") ||
      (key === "bt_companies" &&
        !u.pathname.startsWith("/companies-markets/")) ||
      !patterns[kind].test(u.pathname)
    )
      continue;
    recognized++;
    const url = u.origin + u.pathname;
    const title = unbox(raw).replace(/\s+/g, " ").slice(0, 320);
    if (
      /\/(?:cna-now-[\w-]+-live-blog-\d+|st-live-news-as-it-happens\d*)\/?$/.test(
        u.pathname,
      )
    )
      continue;
    // Larger sitemaps contain years of general policy and awareness material.
    if (
      official &&
      !/(?:data-(?:leak|breach|security-incident|exposure)|cyber-?(?:attack|security-incident)|ransomware-attack|unauthorised-(?:access|disclosure)|personal-(?:data|information)-(?:of|leak|breach|compromis))/i.test(
        u.pathname,
      )
    )
      continue;
    const hint = (u.pathname + " " + title).replace(/[-_]+/g, " ");
    if (
      key === "official_pdpc" &&
      /(?:handbook|guides?-to|guides?-on|workshop|consultation)/i.test(
        u.pathname,
      )
    )
      continue;
    if (
      !relevant.test(hint) &&
      !additional.test(hint) &&
      !chinese.test(title) &&
      !(key === "mothership" && /-cybersecurity\/?$/.test(u.pathname)) &&
      !(key === "st_business" && /\bbreach\b.{0,80}\bcyber/i.test(hint))
    )
      continue;
    entries.set(url, { key, url, fingerprint: await digest(title || url) });
    if (entries.size === 60) break;
  }
  if (!recognized) throw Error("Unrecognised source");
  return [...entries.values()];
}

async function readBody(response, maxBytes) {
  const reader = response.body.getReader(),
    decoder = new TextDecoder();
  let bytes = 0,
    body = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return body + decoder.decode();
    bytes += value.byteLength;
    if (bytes > maxBytes) {
      await reader.cancel();
      throw Error("Source too large");
    }
    body += decoder.decode(value, { stream: true });
  }
}
export async function poll(
  key,
  previous = {},
  get = (url, init) => fetch(url, init),
) {
  if (!Object.hasOwn(feeds, key)) throw Error("Unknown source");
  const headers = { "User-Agent": "SafeSG/1.0 (public news review)" };
  if (previous.etag) headers["If-None-Match"] = previous.etag;
  if (previous.modified) headers["If-Modified-Since"] = previous.modified;
  const r = await get(feeds[key], {
    headers,
    redirect: "manual",
    signal: AbortSignal.timeout(12000),
  });
  if (r.status === 304 && (previous.etag || previous.modified))
    return { entries: [], state: { ...previous, code: 304 } };
  if (r.status !== 200)
    return { entries: [], state: { ...previous, code: r.status } };
  const entries = await parseLinks(
    key,
    await readBody(r, Object.hasOwn(authorities, key) ? 3000000 : 2000000),
  );
  return {
    entries,
    state: {
      code: 200,
      etag: r.headers.get("etag")?.slice(0, 300),
      modified: r.headers.get("last-modified")?.slice(0, 100),
    },
  };
}

// Keep only discovery metadata. A replay from either CNA feed must not reset first_seen.
export function mergeQueue(before, batches, now) {
  const keep = before.filter((x) => now - x.seen < 14 * 86400000);
  const existing = new Map(keep.map((row) => [row.url, row]));
  for (const batch of batches)
    for (const item of batch.entries) {
      const old = existing.get(item.url);
      if (old && (old.key !== item.key || old.fingerprint === item.fingerprint))
        continue;
      existing.set(item.url, { ...item, seen: old?.seen ?? now, changed: now });
    }
  const rows = [...existing.values()].sort((a, b) => b.changed - a.changed);
  return { entries: rows.slice(0, 300), overflow: rows.length > 300 };
}
export async function collect(
  storage,
  now = Date.now(),
  get = (url, init) => fetch(url, init),
) {
  const old = storage.get("queue") ?? { checks: {}, entries: [] };
  if (
    old.completed &&
    now - old.completed < 300000 &&
    Object.keys(feeds).every((key) => Object.hasOwn(old.checks, key)) &&
    Object.values(old.checks).some((v) => v.code === 200 || v.code === 304)
  )
    return old;
  const keys = Object.keys(feeds);
  const result = await Promise.all(
    keys.map(async (k) => {
      try {
        return await poll(k, old.checks[k], get);
      } catch (err) {
        const reason = [
          "Unexpected XML",
          "Unrecognised source",
          "Source too large",
        ].includes(err.message)
          ? err.message
          : err.name;
        return { entries: [], state: { ...old.checks[k], code: 0, reason } };
      }
    }),
  );
  const checks = Object.fromEntries(keys.map((k, i) => [k, result[i].state]));
  const value = {
    completed: now,
    checks,
    ...mergeQueue(old.entries, result, now),
  };
  storage.put("queue", value);
  return value;
}
export function privateBatch(value) {
  if (!value) return null;
  return {
    ...value,
    errors: Object.fromEntries(
      Object.entries(value.checks)
        .filter(([, v]) => v.code === 0)
        .map(([k, v]) => [k, v.reason]),
    ),
    checks: Object.fromEntries(
      Object.entries(value.checks).map(([k, v]) => [k, v.code]),
    ),
  };
}

// Older signed clients validate the exact source roster. Keep them running
// while a scanner is offline during an edge rollout.
const addedInV3 = new Set([
  "official_imda",
  "official_pdpc",
  "st_business",
  "bt_tech",
]);
export function legacyInbox(batch, version = "1") {
  if (!batch) return batch;
  if (version === "3") return batch;
  const allowed = (key) =>
    !addedInV3.has(key) &&
    (version === "2" || !Object.hasOwn(authorities, key));
  const news = (rows) =>
    Object.fromEntries(
      Object.entries(rows ?? {}).filter(([key]) => allowed(key)),
    );
  return {
    ...batch,
    checks: news(batch.checks),
    errors: news(batch.errors),
    entries: batch.entries.filter((row) => allowed(row.key)),
  };
}

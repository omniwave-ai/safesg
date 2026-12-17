// A private early look between verification runs. Never fetch a URL from a feed.
import extraTerms from "../collectors/news-terms.json" with { type: "json" };
const additional = new RegExp(extraTerms.join("|"), "i");
export const feeds = {
  cna: "https://www.channelnewsasia.com/api/v1/rss-outbound-feed?_format=xml&category=10416",
  cna_topic: "https://www.channelnewsasia.com/topic/data-breach",
  straits_times: "https://www.straitstimes.com/news/singapore/rss.xml",
  business_times: "https://www.businesstimes.com.sg/rss/singapore",
  mothership: "https://mothership.sg/feed/",
  ms_news: "https://mustsharenews.com/feed/",
  ms_news_search: "https://mustsharenews.com/?s=data+breach&feed=rss2",
  independent: "https://theindependent.sg/feed.xml",
};
const patterns = {
  cna: /^\/singapore\/[\w-]+-\d+$/,
  straits_times: /^\/(?:singapore|tech)\/[\w/-]+$/,
  business_times: /^\/(?:singapore|companies-markets)\/[\w-]+$/,
  mothership: /^\/20\d\d\/\d\d\/[\w-]+\/?$/,
  ms_news: /^\/[\w-]+\/?$/,
  independent: /^\/[\w-]+\/?$/,
};
const relevant =
  /data (?:breach|security|leak|theft|expos|stolen|compromis|accessed)|cyber ?(?:attack|security incident|incident|breach)|personal (?:data|information(?! sessions?\b))|passport (?:data|details)|ransomware|unauthori[sz]ed (?:access|disclosure)|customer (?:information|details)/i;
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
export async function parseLinks(key, text) {
  const base = new URL(feeds[key]);
  const kind =
    key === "cna_topic" ? "cna" : key === "ms_news_search" ? "ms_news" : key;
  const host = key === "independent" ? "theindependent.sg" : base.host;
  if (key !== "cna_topic" && /<!DOCTYPE|<!ENTITY/i.test(text))
    throw Error("Unexpected XML");
  const candidates =
    key === "cna_topic"
      ? Array.from(
          text.matchAll(/<a\s[^>]*?href=["']([^"']+)["'][^>]*>/gi),
          (m) => [m[1], ""],
        )
      : key === "mothership"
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
  for (const [href, raw] of candidates.slice(0, 1000)) {
    if (href.length > 700 || !href || /[\x00-\x1f\\]/.test(href)) continue;
    let u;
    try {
      u = new URL(unbox(href), base);
    } catch {
      continue;
    }
    if (
      u.protocol !== "https:" ||
      u.host !== host ||
      u.username ||
      u.password ||
      u.pathname.includes("//") ||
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
    const hint = (u.pathname + " " + title).replace(/[-_]+/g, " ");
    if (!relevant.test(hint) && !additional.test(hint)) continue;
    entries.set(url, { key, url, fingerprint: await digest(title || url) });
    if (entries.size === 60) break;
  }
  if (!recognized) throw Error("Unrecognised source");
  return [...entries.values()];
}

async function readBody(response) {
  const reader = response.body.getReader(),
    decoder = new TextDecoder();
  let bytes = 0,
    body = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return body + decoder.decode();
    bytes += value.byteLength;
    if (bytes > 2000000) {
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
  const entries = await parseLinks(key, await readBody(r));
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

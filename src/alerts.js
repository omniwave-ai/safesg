import release from "../data/release.json" with { type: "json" };
import { mailFor, origin, screen } from "./alerts-mail.js";

const day = 86400,
  consent = "alerts-v1",
  limit = 2048;
const time = () => Math.floor(Date.now() / 1000);
const token = () => crypto.randomUUID().replaceAll("-", "");
const ready = (env) =>
  env.ALERTS_ENABLED === "true" &&
  env.QUARTERLY_DB &&
  env.RESEND_API_KEY &&
  emailOK(env.ALERTS_FROM || "");
const stmt = (db, sql, ...args) => db.prepare(sql).bind(...args);
function emailOK(value) {
  const [local, domain, ...extra] = value.split("@");
  return (
    value.length <= 254 &&
    !extra.length &&
    domain &&
    local.length <= 64 &&
    /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/i.test(local) &&
    !/^\.|\.\.|\.$/.test(local) &&
    /\.[a-z]{2,63}$/i.test(domain) &&
    domain
      .split(".")
      .every((part) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(part))
  );
}
async function body(request) {
  const reader = request.body?.getReader();
  if (!reader || Number(request.headers.get("content-length")) > limit)
    return null;
  const bytes = new Uint8Array(limit);
  let pos = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    if (pos + value.length > limit) {
      await reader.cancel();
      return null;
    }
    bytes.set(value, pos);
    pos += value.length;
  }
  const data = bytes.subarray(0, pos);
  const type = request.headers.get("content-type") || "";
  if (type.startsWith("multipart/form-data;"))
    return new Response(data, { headers: { "content-type": type } }).formData();
  return new URLSearchParams(new TextDecoder().decode(data));
}
const publicHeaders = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy":
    "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
};
function page(text, code = 200, action = "", key = "") {
  return new Response(screen(text, action, key), {
    status: code,
    headers: { ...publicHeaders, "Content-Type": "text/html; charset=utf-8" },
  });
}
const messages = {
  received: "You’re subscribed to SafeSG breach alerts.",
  invalid: "Please check your email address and consent, then try again.",
  retry: "We couldn’t accept this request right now. Please try again later.",
  unavailable: "Breach alert signups are currently unavailable.",
};
export async function alertRequest(request, env) {
  const url = new URL(request.url);
  const action = url.pathname.slice("/alerts/".length);
  if (url.pathname === "/alerts/status" && request.method === "GET") {
    let enabled = false;
    try {
      if (url.origin === origin && ready(env))
        enabled = !!(await env.QUARTERLY_DB.prepare(
          "SELECT id FROM alert_state WHERE id=1",
        ).first());
    } catch {
      /* unavailable during configuration */
    }
    return Response.json({ enabled }, { headers: publicHeaders });
  }
  const respond = (status, code) =>
    request.headers.get("Accept")?.includes("text/html")
      ? page(messages[status], code)
      : Response.json({ status }, { status: code, headers: publicHeaders });
  const invalid = () =>
    page(
      "This link has expired or is invalid. Request a fresh email from SafeSG.",
      400,
    );
  if (
    url.origin !== origin ||
    url.pathname !== "/alerts/" + action ||
    !["subscribe", "confirm", "unsubscribe"].includes(action)
  )
    return respond("invalid", 403);
  if (action === "subscribe" && !ready(env)) return respond("unavailable", 503);
  if (request.method === "GET" && action !== "subscribe") {
    const key = url.searchParams.get("token");
    if (!/^[0-9a-f]{32}$/.test(key)) return invalid();
    return page(
      action === "confirm"
        ? "Confirm to receive an email when SafeSG publishes a newly disclosed breach in Singapore. You can unsubscribe at any time."
        : "Stop receiving new breach alerts. This will not change any separate Quarterly signup.",
      200,
      action,
      key,
    );
  }
  if (request.method !== "POST") return respond("invalid", 405);
  const oneClick = action === "unsubscribe" && url.searchParams.has("token");
  // no-referrer can suppress the Origin on a native form POST. Only
  // token-authenticated actions support this, never public signups.
  const requestOrigin = request.headers.get("Origin");
  const privateForm =
    action !== "subscribe" && [null, "null"].includes(requestOrigin);
  if (
    !oneClick &&
    (url.search ||
      (requestOrigin !== origin && !privateForm) ||
      ![null, "same-origin"].includes(request.headers.get("Sec-Fetch-Site")))
  )
    return respond("invalid", 403);
  const mime = request.headers.get("content-type")?.split(";")[0].trim();
  if (
    mime !== "application/x-www-form-urlencoded" &&
    !(oneClick && mime === "multipart/form-data")
  )
    return respond("invalid", 415);
  try {
    const db = env.QUARTERLY_DB,
      now = time();
    if (action === "subscribe") {
      const ip = request.headers.get("CF-Connecting-IP") || "local";
      if (!(await env.SIGNUP_LIMIT.limit({ key: "alerts:" + ip })).success)
        return respond("retry", 429);
    }
    const fields = await body(request);
    if (!fields) return respond("invalid", 413);
    if (action === "subscribe") {
      if (
        fields.getAll("email").length !== 1 ||
        fields.getAll("consent").length !== 1 ||
        fields.get("consent") !== consent
      )
        return respond("invalid", 422);
      const email = fields.get("email").trim().toLowerCase();
      if (!emailOK(email)) return respond("invalid", 422);
      if (fields.get("website")) return respond("received", 202);
      if (!(await db.prepare("SELECT id FROM alert_state WHERE id=1").first()))
        return respond("unavailable", 503);
      const source = fields.get("source");
      // Freeze the published selection for retries under the same provider key.
      const feed = await env.ASSETS.fetch(
        new Request(origin + "/welcome.json"),
      );
      if (!feed.ok) return respond("unavailable", 503);
      const stories = await feed.json();
      if (
        !Array.isArray(stories) ||
        !stories.length ||
        stories.length > 3 ||
        stories.some(
          (r) =>
            !/^SG-\d+$/.test(r.id) ||
            typeof r.title !== "string" ||
            !/^\d{4}-\d{2}-\d{2}$/.test(r.disclosed),
        )
      )
        return respond("unavailable", 503);
      const id = token();
      await db.batch([
        stmt(
          db,
          "DELETE FROM alert_subscribers WHERE email=? AND confirmed_at IS NULL",
          email,
        ),
        stmt(
          db,
          "INSERT INTO alert_subscribers(id,email,consent,requested_at,confirmed_at,stop_token,source) VALUES(?,?,?,?,?,?,?) ON CONFLICT(email) DO NOTHING",
          id,
          email,
          consent,
          now,
          now,
          token(),
          ["Header", "Recent disclosures", "Footer"].includes(source)
            ? source
            : "Website",
        ),
        stmt(
          db,
          "INSERT INTO alert_outbox(subscriber,item,summary,queued_at,next_try) SELECT id,'welcome',?,?,? FROM alert_subscribers WHERE id=?",
          JSON.stringify(stories),
          now,
          now,
          id,
        ),
      ]);
      // Queue the welcome message. Delivery latency must not disclose
      // whether the address already receives alerts.
      return respond("received", 202);
    }
    const key = oneClick ? url.searchParams.get("token") : fields.get("token");
    if (!/^[0-9a-f]{32}$/.test(key)) return invalid();
    if (action === "unsubscribe") {
      if (oneClick && fields.get("List-Unsubscribe") !== "One-Click")
        return invalid();
      await stmt(
        db,
        "DELETE FROM alert_subscribers WHERE stop_token=?",
        key,
      ).run();
      return page("You’re unsubscribed from SafeSG breach alerts.");
    }
    if (!ready(env)) return page(messages.unavailable, 503);
    const [confirmed] = await db.batch([
      stmt(
        db,
        "UPDATE alert_subscribers SET confirmed_at=?,confirm_token=NULL WHERE confirm_token=? AND confirmed_at IS NULL AND requested_at>?",
        now,
        key,
        now - day,
      ),
      db.prepare(
        "DELETE FROM alert_outbox WHERE item='confirm' AND subscriber IN (SELECT id FROM alert_subscribers WHERE confirmed_at IS NOT NULL)",
      ),
    ]);
    if (!confirmed.meta.changes) return invalid();
    return page(
      "You’re signed up. SafeSG will email you when a new Singapore breach is published.",
    );
  } catch {
    return respond("retry", 503);
  }
}

// Keep retries inside Resend's 24-hour idempotency window. A request may
// have reached the provider even when the response was lost.
async function deliver(env, subscriber, item, now) {
  const db = env.QUARTERLY_DB;
  const claim = await stmt(
    db,
    `UPDATE alert_outbox SET next_try=?,attempts=attempts+1,first_try=COALESCE(first_try,?)
 WHERE subscriber=? AND item=? AND next_try<=? AND accepted_id IS NULL AND attempts<6
 AND (first_try IS NULL OR first_try>?)`,
    now + 900,
    now,
    subscriber,
    item,
    now,
    now - 23 * 3600,
  ).run();
  if (!claim.meta.changes) return "skipped";
  const row = await stmt(
    db,
    `SELECT s.email,s.confirm_token,s.stop_token,o.item,o.disclosed,o.headline,o.summary,o.attempts
 FROM alert_outbox o JOIN alert_subscribers s ON s.id=o.subscriber
 WHERE o.subscriber=? AND o.item=? AND o.item!='confirm' AND s.confirmed_at IS NOT NULL`,
    subscriber,
    item,
  ).first();
  if (!row) return "skipped";
  let accepted = null,
    status = 0;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      // Workers supports manual mode to prevent forwarding the API key.
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
      headers: {
        Authorization: "Bearer " + env.RESEND_API_KEY,
        "Content-Type": "application/json",
        "Idempotency-Key": "safesg/" + subscriber + "/" + item,
      },
      body: JSON.stringify(mailFor(row, env.ALERTS_FROM)),
    });
    status = res.status;
    if (res.ok) {
      const result = await res.json();
      if (typeof result.id === "string" && result.id) accepted = result.id;
    } else await res.body?.cancel();
  } catch {
    /* no body or error details enter logs */
  }
  const retry =
    status !== 0 &&
    status < 500 &&
    status >= 400 &&
    ![408, 409, 429].includes(status)
      ? 6
      : row.attempts;
  await stmt(
    db,
    `UPDATE alert_outbox SET accepted_id=?,last_status=?,attempts=?,next_try=?
 WHERE subscriber=? AND item=?`,
    accepted,
    status,
    retry,
    now + Math.min(900 * 2 ** (retry - 1), 14400),
    subscriber,
    item,
  ).run();
  return accepted
    ? "accepted"
    : status === 429
      ? "limited"
      : retry === 6
        ? "failed"
        : "deferred";
}

async function published(env, version) {
  const read = async (name) => {
    const response = await env.ASSETS.fetch(new Request(origin + "/" + name));
    if (response.status !== 200) throw Error("Missing published asset");
    return response;
  };
  const manifest = await (await read("manifest.json")).json();
  if (manifest.version !== version || !manifest.records)
    throw Error("Invalid alert manifest");
  const bytes = await (await read("incidents.json")).arrayBuffer();
  const hash = Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
  if (hash !== manifest.sha256?.["incidents.json"])
    throw Error("Published data mismatch");
  const { records, release: edition } = JSON.parse(
    new TextDecoder().decode(bytes),
  );
  if (
    edition.version !== version ||
    records.length !== manifest.records ||
    new Set(records.map((x) => x.id)).size !== records.length ||
    records.some(
      (x) =>
        !/^SG-\d{4,}$/.test(x.id) ||
        typeof x.title !== "string" ||
        !x.title ||
        /[\r\n]/.test(x.title),
    )
  )
    throw Error("Unexpected incident feed");
  return records;
}

// This is intentionally a separate operation from enabling signups. A fresh
// database never treats an existing register as a batch of new notifications.
async function ingest(env, now, version, baseline) {
  const db = env.QUARTERLY_DB;
  const state = await db
    .prepare("SELECT version FROM alert_state WHERE id=1")
    .first();
  if (baseline && state) return { status: "already-seeded" };
  if (!baseline && !state) throw Error("Seed alert baseline first");
  if (state?.version === version) return { status: "unchanged" };
  // Ignore stale deployments and rollbacks, even with overlapping cron runs.
  if (
    state &&
    state.version.localeCompare(version, "en", { numeric: true }) > 0
  )
    throw Error("Stale alert edition");
  const records = await published(env, version);
  const ids = JSON.stringify(records.map((x) => x.id));
  if (baseline) {
    const results = await db.batch([
      stmt(
        db,
        "INSERT OR IGNORE INTO alert_seen SELECT value,?,? FROM json_each(?) WHERE NOT EXISTS (SELECT 1 FROM alert_state)",
        version,
        now,
        ids,
      ),
      stmt(
        db,
        "INSERT OR IGNORE INTO alert_state(id,version,baseline_count,baseline_at) VALUES(1,?,?,?)",
        version,
        records.length,
        now,
      ),
    ]);
    return { status: "seeded", baseline: results[0].meta.changes };
  }
  const date = (offset) =>
    new Date((now + 8 * 3600 + offset * day) * 1000).toISOString().slice(0, 10);
  const first = date(-6),
    last = date(0);
  const notices = [];
  for (const r of records) {
    const d = r.disclosed?.slice(0, 10);
    if (d && d >= first && d <= last && /^\d{4}-\d\d-\d\d$/.test(d)) {
      const name =
        typeof r.organisation === "string"
          ? r.organisation.replace(/\s+/g, " ").trim()
          : "";
      const title =
        name &&
        ![name, ...(r.related || [])].some(
          (alias) =>
            typeof alias === "string" &&
            alias.length > 1 &&
            r.title.toLowerCase().includes(alias.toLowerCase()),
        )
          ? name + " · " + r.title
          : r.title;
      notices.push({
        id: r.id,
        title,
        day: d,
        summary: typeof r.summary === "string" ? r.summary.trim() : "",
      });
    }
  }
  // Atomic insertion only for new identifiers. Amendments, retrospective
  // imports and regulator-only entries are marked seen but never broadcast.
  const results = await db.batch([
    stmt(
      db,
      `INSERT OR IGNORE INTO alert_outbox(subscriber,item,headline,summary,disclosed,queued_at,next_try)
      SELECT s.id,json_extract(j.value,'$.id'),json_extract(j.value,'$.title'),json_extract(j.value,'$.summary'),json_extract(j.value,'$.day'),?,?
      FROM json_each(?) j CROSS JOIN alert_subscribers s
      WHERE s.confirmed_at IS NOT NULL AND s.confirmed_at<=?
      AND NOT EXISTS (SELECT 1 FROM alert_seen WHERE incident=json_extract(j.value,'$.id'))
      AND NOT EXISTS (SELECT 1 FROM alert_outbox w, json_each(w.summary) story
        WHERE w.subscriber=s.id AND w.item='welcome' AND json_extract(story.value,'$.id')=json_extract(j.value,'$.id'))
      AND EXISTS (SELECT 1 FROM alert_state WHERE id=1 AND version=?)`,
      now,
      now,
      JSON.stringify(notices),
      now,
      state.version,
    ),
    stmt(
      db,
      `INSERT OR IGNORE INTO alert_seen SELECT value,?,? FROM json_each(?)
      WHERE EXISTS (SELECT 1 FROM alert_state WHERE id=1 AND version=?)`,
      version,
      now,
      ids,
      state.version,
    ),
    stmt(
      db,
      "UPDATE alert_state SET version=? WHERE id=1 AND version=?",
      version,
      state.version,
    ),
  ]);
  return { status: "processed", queued: results[0].meta.changes };
}

export async function dispatchAlerts(env, edition = release.version) {
  const baseline = env.ALERTS_ENABLED === "baseline";
  if (!baseline && !ready(env)) return { status: "disabled" };
  const db = env.QUARTERLY_DB,
    now = time();
  try {
    if (baseline) return await ingest(env, now, edition, true);
    if (now % 3600 < 60)
      await db.batch([
        stmt(
          db,
          "DELETE FROM alert_subscribers WHERE confirmed_at IS NULL AND requested_at<=?",
          now - day,
        ),
        stmt(db, "DELETE FROM alert_outbox WHERE queued_at<=?", now - 7 * day),
      ]);
    const report = await ingest(env, now, edition, false);
    const { results } = await stmt(
      db,
      `SELECT subscriber,item FROM alert_outbox
     WHERE accepted_id IS NULL AND next_try<=? AND attempts<6
     AND (first_try IS NULL OR first_try>?)
     ORDER BY next_try,queued_at,subscriber,item LIMIT 10`,
      now,
      now - 23 * 3600,
    ).all();
    let count = 0;
    for (const { subscriber, item } of results) {
      if (count++) await new Promise((resolve) => setTimeout(resolve, 250));
      const result = await deliver(env, subscriber, item, now);
      report[result] = (report[result] || 0) + 1;
      if (result === "limited") break;
    }
    // Aggregates only. The body, provider errors and addresses remain private.
    if (report.queued || results.length)
      console.log("SafeSG breach alerts", report);
    return report;
  } catch {
    // Isolate the subscription pipeline from the public collector.
    console.error(
      "SafeSG breach alerts unavailable. Check D1, baseline and release assets.",
    );
    return { status: "unavailable" };
  }
}

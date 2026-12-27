import { sessionRecord } from "./crm-notice.js";
import { Webhook } from "standardwebhooks";
import { createRemoteJWKSet, jwtVerify } from "jose";

const issuer = "https://zeroonedigital.cloudflareaccess.com";
const keys = createRemoteJWKSet(new URL(issuer + "/cdn-cgi/access/certs"));
const headers = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};
const empty = (status) => new Response(null, { status, headers });
export async function delivery(request, env) {
  if (request.method !== "POST") return empty(405);
  if (!env.RESEND_WEBHOOK_SECRET) return empty(503);
  const id = request.headers.get("svix-id");
  if (!id || !request.body) return empty(400);
  let event;
  try {
    const reader = request.body.getReader(),
      buf = new Uint8Array(65536);
    let n = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (n + value.length > buf.length) {
        await reader.cancel();
        return empty(413);
      }
      buf.set(value, n);
      n += value.length;
    }
    event = new Webhook(env.RESEND_WEBHOOK_SECRET).verify(
      new TextDecoder().decode(buf.subarray(0, n)),
      {
        "webhook-id": id,
        "webhook-timestamp": request.headers.get("svix-timestamp") || "",
        "webhook-signature": request.headers.get("svix-signature") || "",
      },
    );
  } catch {
    return empty(401);
  }
  const data = event?.data,
    kind = event?.type?.replace(/^email\./, ""),
    stamp = Date.parse(event?.created_at);
  if (
    !event?.type?.startsWith("email.") ||
    ![
      "sent",
      "delivered",
      "delivery_delayed",
      "bounced",
      "complained",
      "failed",
      "suppressed",
    ].includes(kind)
  )
    return empty(204);
  if (
    !env.ALERTS_FROM ||
    ![env.ALERTS_FROM, "SafeSG <" + env.ALERTS_FROM + ">"].includes(data?.from)
  )
    return empty(204);
  if (!Number.isFinite(stamp) || typeof data.email_id !== "string")
    return empty(400);
  // Delivery may beat the provider API response. Join on provider ID at read time.
  await env.QUARTERLY_DB.prepare(
    "INSERT OR IGNORE INTO crm_events(event,provider,kind,occurred) VALUES(?,?,?,?)",
  )
    .bind(id, data.email_id, kind, Math.floor(stamp / 1000))
    .run();
  return empty(204);
}
export async function dashboard(request, env) {
  if (!["POST", "GET"].includes(request.method)) return empty(405);
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (
    !token ||
    !env.CRM_AUD ||
    !env.CRM_OWNER ||
    new URL(request.url).origin !== "https://breaches.01-digital.com"
  )
    return empty(403);
  try {
    const { payload } = await jwtVerify(token, keys, {
      issuer,
      audience: env.CRM_AUD,
      algorithms: ["RS256"],
      requiredClaims: ["exp", "email"],
    });
    if (payload.email !== env.CRM_OWNER) return empty(403);
  } catch {
    return empty(403);
  }
  const db = env.QUARTERLY_DB;
  if (
    request.method === "POST" &&
    (request.headers.get("Sec-Fetch-Site") !== "same-origin" ||
      Number(request.headers.get("Content-Length") || Infinity) > 4096)
  )
    return empty(403);
  const url = {
    searchParams:
      request.method === "POST"
        ? await request.formData()
        : new URLSearchParams(),
  };
  const offset = Math.max(0, parseInt(url.searchParams.get("offset"), 10) || 0);
  const search = (url.searchParams.get("q") || "")
    .trim()
    .toLowerCase()
    .slice(0, 254);
  const list = url.searchParams.get("list") || "";
  const condition =
    " WHERE (?='' OR list=?) AND instr(lower(coalesce(email,'')||' '||replace(subscription,'Confirmed','Active')||' '||coalesce(latest,'')||' '||source),?)>0";
  const [counts, people, campaigns, events] = await db.batch([
    db.prepare(
      "SELECT list,subscription,count(*) n FROM crm_people GROUP BY list,subscription",
    ),
    db
      .prepare(
        "SELECT * FROM crm_people" +
          condition +
          " ORDER BY requested_at DESC,email LIMIT 51 OFFSET ?",
      )
      .bind(list, list, search, offset),
    db.prepare(
      "SELECT * FROM crm_campaigns ORDER BY latest_queue DESC LIMIT 100",
    ),
    db.prepare("SELECT max(occurred) last FROM crm_events"),
    await sessionRecord(db, token),
  ]);
  return new Response(
    render(
      counts.results,
      people.results,
      campaigns.results,
      events.results[0].last,
      { offset, search, list },
    ),
    {
      headers: {
        ...headers,
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy":
          "default-src 'none';style-src 'unsafe-inline';form-action 'self';frame-ancestors 'none';base-uri 'none'",
      },
    },
  );
}
const esc = (v) =>
  String(v ?? "—")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const date = (v) =>
  v
    ? new Date((v + 28800) * 1000).toISOString().slice(0, 16).replace("T", " ")
    : "—";
function table(names, rows) {
  return rows.length
    ? '<div class="scroll" tabindex="0"><table><thead><tr>' +
        names.map((n) => '<th scope="col">' + n + "</th>").join("") +
        "</tr></thead><tbody>" +
        rows
          .map(
            (row) =>
              "<tr>" +
              row.map((v) => "<td>" + esc(v) + "</td>").join("") +
              "</tr>",
          )
          .join("") +
        "</tbody></table></div>"
    : '<p class="empty">No matching records yet.</p>';
}
export function render(
  counts,
  people,
  campaigns,
  last,
  { offset, search, list },
) {
  const metrics = ["Active", "Pending", "Unsubscribed", "Expired"]
    .map(
      (status) =>
        "<article>" +
        status +
        "<b>" +
        counts
          .filter(
            (r) =>
              (r.subscription === "Confirmed" ? "Active" : r.subscription) ===
              status,
          )
          .reduce((n, r) => n + r.n, 0) +
        "</b></article>",
    )
    .join("");
  return `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SafeSG · Subscriber dashboard</title>
<style>*{box-sizing:border-box}body{font:16px/1.5 system-ui;color:#112944;background:#faf9f4;margin:auto;max-width:1520px;padding:3vw}header,section,form{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}header{border-bottom:2px solid;padding:10px 0}strong{font-size:21px}strong span{background:#be351c;color:white;padding:0 5px}h1,h2,b{font:normal clamp(32px,4vw,56px)/1.15 Georgia;margin:30px 0 12px}h2{font-size:29px}article{flex:1;background:white;border-top:3px solid #164a81;padding:14px;min-width:130px}b{display:block;margin:4px 0;font-size:36px}p,small{color:#415975}form{justify-content:start;margin:15px 0}button,input,select,a{font:inherit;border-radius:5px;padding:9px 13px;max-width:100%;border:1px solid #8191a2;background:white;color:inherit}button{background:#103661;color:white;cursor:pointer}.scroll{overflow:auto}table{border-collapse:collapse;width:100%;white-space:nowrap;background:white;font-size:14px}td,th{padding:12px;border-bottom:1px solid #ccd6df;text-align:left}th{background:#102944;color:white}tr:hover{background:#f0f5fb}.empty{padding:25px;background:white;border:1px solid #dce3eb}footer{margin:30px 0;font-size:14px}</style>
<header><strong><span>S</span> SafeSG</strong><small>Private · Singapore time</small></header>
<h1>Subscribers</h1><p>Both lists · ${esc(date(Math.floor(Date.now() / 1000)))} SGT</p><section>${metrics}</section>
<form method="post" action="/crm"><input name="q" aria-label="Search by email, status or source" placeholder="Email, status or source" maxlength="254" value="${esc(search)}"><select aria-label="Mailing list" name="list"><option value="">Both lists</option>${["Alerts", "Quarterly"].map((l) => "<option " + (l === list ? "selected" : "") + ">" + l + "</option>").join("")}</select><button>Search</button><a href="/crm">Reset</a>
${offset ? '<button name="offset" value="' + Math.max(0, offset - 50) + '">Previous</button>' : ""}${people.length > 50 ? '<button name="offset" value="' + (offset + 50) + '">Next</button>' : ""}</form>
${table(
  [
    "Email",
    "List",
    "Status",
    "Latest email",
    "Signed up",
    "Activated",
    "Last sent",
    "Last attempt",
    "Removed",
    "Source",
  ],
  people
    .slice(0, 50)
    .map((p) => [
      p.email,
      p.list,
      p.subscription === "Confirmed" ? "Active" : p.subscription,
      p.latest,
      date(p.requested_at),
      date(p.confirmed_at),
      date(p.last_sent),
      date(p.last_attempt),
      date(p.removed_at),
      p.source,
    ]),
)}
<h2>Email performance</h2><p>Latest 100 campaigns · Last SafeSG delivery event ${date(last)}</p>
${table(
  [
    "Campaign",
    "Queued",
    "Accepted",
    "Sent",
    "Delivered",
    "Delayed",
    "Bounced",
    "Suppressed",
    "Complaints",
    "Failed",
    "Left after",
  ],
  campaigns.map((c) => [
    c.item === "welcome"
      ? "Welcome"
      : c.item === "confirm"
        ? "Confirmation"
        : c.item,
    c.recipients,
    c.accepted,
    c.sent,
    c.delivered,
    c.delayed,
    c.bounced,
    c.suppressed,
    c.complained,
    c.failed,
    c.unsubscribed_after,
  ]),
)}
<footer>Accepted means Resend took the message. Delivered means the receiving mail server accepted it. Left after counts unsubscribes following the last accepted message. Removed addresses are hidden. Quarterly requests are tracked separately.</footer></html>`;
}

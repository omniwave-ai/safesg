import { sendSessionNotices } from "./crm-notice.js";
import { dashboard, delivery } from "./crm.js";
import { alertRequest, dispatchAlerts } from "./alerts.js";
import { subscribe, expireRequests } from "./quarterly-signup.js";
import { snapshotPath, snapshotResponse } from "./snapshot.js";
import { collect, privateBatch, legacyInbox } from "./discovery.js";
import { DurableObject } from "cloudflare:workers";
import {
  currentSchedule,
  decodeReport,
  recordLatest,
} from "./status-report.js";
import release from "../data/release.json" with { type: "json" };

// SQLite-backed synchronous storage keeps the comparison and write together.
// The private inbox and public status use different named instances.
export class Scanner extends DurableObject {
  async inbox(refresh) {
    const store = this.ctx.storage.kv;
    const batch = refresh
      ? await this.ctx.blockConcurrencyWhile(() => collect(store))
      : store.get("queue");
    return privateBatch(batch);
  }
  read() {
    return this.ctx.storage.kv.get("latest") ?? null;
  }
  record(report) {
    return recordLatest(this.ctx.storage.kv, report);
  }
}
const reply = (data, status = 200) =>
  Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    },
  });
const bytes = new TextEncoder();
async function authentic(secret, signature, body) {
  if (!secret || !/^[0-9a-f]{64}$/.test(signature)) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    bytes.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const mac = Uint8Array.from(signature.match(/../g), (pair) =>
    parseInt(pair, 16),
  );
  return crypto.subtle.verify("HMAC", key, mac, body);
}
export default {
  async scheduled(_event, env) {
    if (_event.cron === "* * * * *") {
      await Promise.all([dispatchAlerts(env), sendSessionNotices(env)]);
      return;
    }
    // Keep newsletter maintenance independent of discovery and its health.
    const scan = env.SCANNER.getByName("news-inbox").inbox(true);
    const day = new Date(_event.scheduledTime);
    const jobs = [scan];
    if (
      day.getUTCHours() === 0 &&
      day.getUTCMinutes() === 0 &&
      env.QUARTERLY_DB
    )
      jobs.push(expireRequests(env.QUARTERLY_DB));
    await Promise.all(jobs);
  },
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/crm" || url.pathname === "/crm/")
      return dashboard(request, env);
    if (url.pathname === "/alerts/events") return delivery(request, env);
    if (url.pathname.startsWith("/alerts/")) return alertRequest(request, env);
    if (url.pathname === "/quarterly/subscribe") return subscribe(request, env);
    const snapshot = snapshotPath.exec(url.pathname);
    if (snapshot) return snapshotResponse(request, env.ASSETS, snapshot);
    if (url.pathname === "/private/discovery") {
      const stamp = request.headers.get("X-SafeSG-Time");
      const operation = request.headers.get("X-SafeSG-Operation");
      const message = bytes.encode(
        ["private-discovery-v1", stamp, operation].join("|"),
      );
      if (
        request.method !== "POST" ||
        !/^\d{13}$/.test(stamp) ||
        Math.abs(Date.now() - Number(stamp)) > 60000 ||
        !["collect", "read"].includes(operation) ||
        !(await authentic(
          env.SCAN_SIGNING_KEY,
          request.headers.get("X-SafeSG-Signature") || "",
          message,
        ))
      ) {
        return reply({ error: "Unauthorized" }, 401);
      }
      const inbox = env.SCANNER.getByName("news-inbox");
      const batch = await inbox.inbox(operation === "collect");
      return reply(
        request.headers.get("X-SafeSG-Sources") === "2"
          ? batch
          : legacyInbox(batch),
      );
    }
    if (url.pathname !== "/status.json") return env.ASSETS.fetch(request);
    const scanner = env.SCANNER.getByName("source-checks");
    if (request.method === "GET" || request.method === "HEAD") {
      const scan = currentSchedule(await scanner.read());
      return reply({ site: "SafeSG", edition: release.version, scan });
    }
    if (request.method !== "POST")
      return reply({ error: "Method not allowed" }, 405);
    const signature = request.headers.get("X-SafeSG-Signature") || "";
    if (!signature) return reply({ error: "Unauthorized" }, 401);
    const size = Number(request.headers.get("Content-Length"));
    if (
      !(size > 0 && size <= 4096) ||
      request.headers.get("Content-Type") !== "application/json"
    )
      return reply({ error: "Expected a small JSON summary" }, 400);
    const body = await request.arrayBuffer();
    if (
      body.byteLength !== size ||
      !(await authentic(env.SCAN_SIGNING_KEY, signature, body))
    )
      return reply({ error: "Unauthorized" }, 401);
    let report;
    try {
      report = decodeReport(JSON.parse(new TextDecoder().decode(body)));
    } catch {
      return reply({ error: "Invalid summary" }, 400);
    }
    const result = await scanner.record(report);
    return reply(
      { result, completed: report.completed },
      result === "conflict" ? 409 : 200,
    );
  },
};

import { DurableObject } from "cloudflare:workers";
import { decodeReport, recordLatest } from "./status-report.js";
import release from "../data/release.json" with { type: "json" };

// SQLite-backed synchronous storage keeps the comparison and write together.
// Only one small summary survives, including across UI deployments.
export class Scanner extends DurableObject {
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
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== "/status.json") return env.ASSETS.fetch(request);
    const scanner = env.SCANNER.getByName("source-checks");
    if (request.method === "GET" || request.method === "HEAD") {
      const scan = await scanner.read();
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

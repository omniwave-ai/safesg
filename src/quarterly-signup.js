// No outbound mail and no public read endpoint. Admission to the mailing list
// requires a separate, verified address confirmation. Times are Unix seconds.
const version = "quarterly-v1";
const maxBytes = 1536;
const retention = 90 * 86400;

export async function expireRequests(db, now = Math.floor(Date.now() / 1000)) {
  return db
    .prepare(
      "DELETE FROM quarterly_requests WHERE confirmed_at IS NULL AND requested_at <= ?",
    )
    .bind(now - retention)
    .run();
}

function validEmail(value) {
  const halves = value.split("@");
  if (halves.length !== 2 || value.length > 254) return false;
  const [local, domain] = halves;
  const labels = domain.split(".");
  return (
    local.length > 0 &&
    local.length <= 64 &&
    !local.startsWith(".") &&
    !local.endsWith(".") &&
    !local.includes("..") &&
    /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/i.test(local) &&
    labels.length > 1 &&
    /^[a-z]{2,63}$/i.test(labels.at(-1)) &&
    labels.every((label) =>
      /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label),
    )
  );
}

async function readBody(request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let value = "",
    length = 0;
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    length += chunk.value.byteLength;
    if (length > maxBytes) {
      await reader.cancel();
      return null;
    }
    value += decoder.decode(chunk.value, { stream: true });
  }
  return new URLSearchParams(value + decoder.decode());
}

export async function subscribe(request, env) {
  const url = new URL(request.url);
  function respond(status, code) {
    const headers = {
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex",
    };
    if (code === 405) headers.Allow = "POST";
    if (code === 429) headers["Retry-After"] = "60";
    if (
      request.method === "POST" &&
      request.headers.get("Accept")?.includes("text/html") &&
      code !== 403
    ) {
      headers.Location = new URL("/quarterly#" + status, url.origin).href;
      return new Response(null, { status: 303, headers });
    }
    return Response.json({ status }, { status: code, headers });
  }
  if (request.method !== "POST") return respond("invalid", 405);
  if (
    url.search ||
    request.headers.get("Origin") !== url.origin ||
    !["same-origin", null].includes(request.headers.get("Sec-Fetch-Site"))
  )
    return respond("invalid", 403);
  if (
    request.headers.get("content-type")?.split(";")[0].trim() !==
    "application/x-www-form-urlencoded"
  )
    return respond("invalid", 415);
  if (Number(request.headers.get("Content-Length")) > maxBytes)
    return respond("invalid", 413);
  try {
    const ip = request.headers.get("CF-Connecting-IP") || "local";
    const limit = await env.SIGNUP_LIMIT.limit({ key: ip });
    if (!limit.success) return respond("retry", 429);
    const data = await readBody(request);
    if (
      !data ||
      data.getAll("email").length !== 1 ||
      data.get("consent") !== version
    )
      return respond("invalid", 422);
    const email = data.get("email").trim().toLowerCase();
    if (!validEmail(email)) return respond("invalid", 422);
    if (!data.get("website")) {
      const now = Math.floor(Date.now() / 1000);
      // Repeated requests cannot extend a pending request's life or change a
      // confirmed subscription. An expired request can start a fresh 90 days.
      const write = await env.QUARTERLY_DB.prepare(
        "INSERT INTO quarterly_requests(email,requested_at,consent) VALUES(?,?,?) ON CONFLICT(email) DO UPDATE SET requested_at=excluded.requested_at, consent=excluded.consent WHERE confirmed_at IS NULL AND requested_at<=?",
      )
        .bind(email, now, version, now - retention)
        .run();
      if (!write.success) return respond("retry", 503);
    }
    return respond("received", 202);
  } catch {
    // Never echo or log addresses, SQL errors or request bodies.
    return respond("retry", 503);
  }
}

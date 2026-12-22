import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { expireRequests, subscribe } from "../src/quarterly-signup.js";
import { quarterlyHTML, quarterlyRSS } from "../scripts/newsletter.mjs";

const origin = "https://breaches.01-digital.com";
const base = { email: "Reader+news@example.org", consent: "quarterly-v1" };
function send(env, fields = {}, headers = {}) {
  return subscribe(
    new Request(origin + "/quarterly/subscribe", {
      method: "POST",
      headers: { Origin: origin, ...headers },
      body: new URLSearchParams({ ...base, ...fields }),
    }),
    env,
  );
}
function fixture(t) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(readFileSync("migrations/0001_quarterly.sql", "utf8"));
  const env = {
    SIGNUP_LIMIT: { limit: async () => ({ success: true }) },
    QUARTERLY_DB: {
      prepare(sql) {
        return {
          bind(...params) {
            return {
              async run() {
                db.prepare(sql).run(...params);
                return { success: true };
              },
            };
          },
        };
      },
    },
  };
  return {
    db,
    env,
    rows: () => db.prepare("SELECT * FROM quarterly_requests").all(),
  };
}
test("a new request is pending. Replays neither reveal nor change membership", async (t) => {
  const { db, env, rows } = fixture(t);
  const res = await send(env);
  assert.equal(res.status, 202);
  assert.equal(res.headers.get("cache-control"), "no-store");
  const body = await res.text();
  assert.equal(body, '{"status":"received"}');
  assert.equal(rows()[0].email, "reader+news@example.org");
  assert.equal(rows()[0].confirmed_at, null);
  db.exec("UPDATE quarterly_requests SET requested_at=requested_at-120");
  const before = rows();
  assert.equal(
    await (await send(env, { email: "READER+NEWS@example.org" })).text(),
    body,
  );
  assert.deepEqual(rows(), before);
  db.exec("UPDATE quarterly_requests SET confirmed_at=requested_at+20");
  const confirmed = rows();
  assert.equal(await (await send(env)).text(), body);
  assert.deepEqual(rows(), confirmed);
});
test("invalid, cross-site, throttled and automated requests add no addresses", async (t) => {
  const { rows, env } = fixture(t);
  for (const email of [
    "",
    "x@y",
    "<a>@example.org",
    "a..b@ex.org",
    "First User@example.org",
    "a@example.org\r\ncc:other@example.org",
    "a@-x.org",
    "x".repeat(65) + "@example.org",
  ])
    assert.equal((await send(env, { email })).status, 422);
  assert.equal((await send(env, { consent: "other" })).status, 422);
  assert.equal((await send(env, { website: "hidden" })).status, 202);
  assert.equal(
    (await send(env, {}, { Origin: "https://example.org" })).status,
    403,
  );
  assert.equal(
    (await subscribe(new Request(origin + "/quarterly/subscribe"), env)).status,
    405,
  );
  assert.equal(
    (await send(env, {}, { "Content-Type": "text/plain" })).status,
    415,
  );
  env.SIGNUP_LIMIT.limit = async () => ({ success: false });
  assert.equal((await send(env)).status, 429);
  assert.deepEqual(rows(), []);
});
test("native form responses never include an email and write faults cannot look successful", async (t) => {
  const { env } = fixture(t);
  const res = await send(env, {}, { accept: "text/html" });
  assert.equal(res.status, 303);
  assert.equal(res.headers.get("location"), origin + "/quarterly#received");
  env.QUARTERLY_DB.prepare = () => {
    throw Error(base.email);
  };
  const fail = await send(env);
  assert.equal(fail.status, 503);
  assert.equal(await fail.text(), '{"status":"retry"}');
});
test("expiry removes unconfirmed requests only, including the boundary", async (t) => {
  const { env, rows, db } = fixture(t);
  await send(env);
  const created = rows()[0].requested_at;
  await expireRequests(env.QUARTERLY_DB, created + 90 * 86400 - 1);
  assert.equal(rows().length, 1);
  db.exec(
    "INSERT INTO quarterly_requests VALUES ('second@example.com',1,'quarterly-v1',10)",
  );
  await expireRequests(env.QUARTERLY_DB, created + 90 * 86400);
  assert.deepEqual(
    rows().map((r) => r.email),
    ["second@example.com"],
  );
});
test("signup and feed contain public preview only", () => {
  const html = quarterlyHTML({ metadata: "", header: "", footer: "" });
  assert.match(html, /action="\/quarterly\/subscribe" method="post"/);
  assert.match(html, /id="reader-email" type="email"/);
  assert.match(html, /name="consent" value="quarterly-v1"/);
  assert.match(quarterlyRSS(), /urn:safesg:quarterly:2027-01:preview/);
  assert.doesNotMatch(
    html + quarterlyRSS(),
    /private draft|183 cases|9,827|4,801/i,
  );
});

import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { Webhook } from "standardwebhooks";
import { dashboard, delivery, render } from "../src/crm.js";
test("private CRM rejects missing identity and unsigned events. Signed retries and late events count once", async () => {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys=ON");
  for (const file of [
    "0001_quarterly",
    "0002_alerts",
    "0003_crm",
    "0004_crm_access",
  ])
    db.exec(readFileSync("migrations/" + file + ".sql", "utf8"));
  const env = {
    CRM_OWNER: "test@example.invalid",
    CRM_AUD: "app",
    ALERTS_FROM: "sender@example.invalid",
    RESEND_WEBHOOK_SECRET: "whsec_" + btoa("sample-only-01234567890123456789"),
    QUARTERLY_DB: {
      prepare: (sql) => ({
        bind: (...args) => ({ run: () => db.prepare(sql).run(...args) }),
      }),
    },
  };
  assert.equal(
    (await dashboard(new Request("https://breaches.01-digital.com/crm"), env))
      .status,
    403,
  );
  const send = async (kind, id, from = env.ALERTS_FROM, invalid = false) => {
    const now = new Date(),
      body = JSON.stringify({
        type: "email." + kind,
        created_at: now.toISOString(),
        data: { email_id: "provider", from },
      });
    const signature = new Webhook(env.RESEND_WEBHOOK_SECRET).sign(
      id,
      now,
      body,
    );
    return (
      await delivery(
        new Request("https://example.invalid/", {
          method: "POST",
          body: body + (invalid ? " " : ""),
          headers: {
            "svix-id": id,
            "svix-timestamp": String(Math.floor(now / 1000)),
            "svix-signature": signature,
          },
        }),
        env,
      )
    ).status;
  };
  assert.equal(await send("sent", "bad", undefined, true), 401);
  assert.equal(await send("sent", "other", "other@example.invalid"), 204);
  for (const kind of ["delivered", "delivered", "sent"])
    assert.equal(await send(kind, kind), 204);
  assert.equal(db.prepare("select count(*) n from crm_events").get().n, 2);
  db.exec(`INSERT INTO alert_subscribers(id,email,requested_at,confirmed_at,consent,stop_token) VALUES ('x','private@example.invalid',1,2,'alerts-v1','test');
INSERT INTO alert_outbox(subscriber,item,queued_at,next_try) VALUES ('x','SG-1234',3,4);
UPDATE alert_outbox SET first_try=4,accepted_id='provider'; DELETE FROM alert_outbox;`);
  assert.equal(
    db.prepare("select latest from crm_people").get().latest,
    "delivered",
  );
  assert.equal(
    db.prepare("select delivered from crm_campaigns").get().delivered,
    1,
  );
  db.exec("DELETE FROM alert_subscribers");
  const p = db.prepare("select * from crm_people").get();
  assert.equal(p.email, null);
  assert.equal(p.subscription, "Unsubscribed");
  assert.equal(
    db.prepare("select unsubscribed_after from crm_campaigns").get()
      .unsubscribed_after,
    1,
  );
  assert(
    !render([], [], [], null, {
      offset: 0,
      search: '"><script>',
      list: "",
    }).includes("<script>"),
  );
  db.close();
});
test("Access owner can search the CRM. Another signed identity is rejected", async (t) => {
  const { generateKeyPair, exportJWK, SignJWT } = await import("jose");
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const key = { ...(await exportJWK(publicKey)), kid: "example" };
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ keys: [key] }),
  );
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  for (const file of [
    "0001_quarterly",
    "0002_alerts",
    "0003_crm",
    "0004_crm_access",
  ])
    db.exec(readFileSync("migrations/" + file + ".sql", "utf8"));
  db.exec(
    "INSERT INTO quarterly_requests(email,requested_at,consent) VALUES ('reader@example.invalid',123,'sample')",
  );
  const statement = (sql, ...args) => ({
    bind: (...p) => statement(sql, ...p),
    resultsFor: () => db.prepare(sql).all(...args),
  });
  const env = {
    CRM_AUD: "only-this-app",
    CRM_OWNER: "owner@example.invalid",
    QUARTERLY_DB: {
      prepare: statement,
      batch: async (q) => q.map((s) => ({ results: s.resultsFor() })),
    },
  };
  const visit = async (email, q, options = {}) => {
    const token = await new SignJWT({ email })
      .setProtectedHeader({ alg: "RS256", kid: "example" })
      .setIssuer("https://zeroonedigital.cloudflareaccess.com")
      .setAudience(options.audience ?? env.CRM_AUD)
      .setExpirationTime(options.expiry ?? "1m")
      .sign(privateKey);
    const body = new URLSearchParams({ q });
    return dashboard(
      new Request("https://breaches.01-digital.com/crm", {
        method: "POST",
        headers: {
          "Cf-Access-Jwt-Assertion": token,
          "Sec-Fetch-Site": options.site ?? "same-origin",
          "Content-Length": String(body.toString().length),
        },
        body,
      }),
      env,
    );
  };
  assert.equal((await visit("other@example.invalid", "")).status, 403);
  for (const options of [
    { audience: "other-app" },
    { expiry: 1 },
    { site: "cross-site" },
  ]) {
    assert.equal((await visit(env.CRM_OWNER, "", options)).status, 403);
  }
  const notices = () =>
    db.prepare("SELECT count(*) n FROM crm_access_notice").get().n;
  assert.equal(notices(), 0);
  const r = await visit(env.CRM_OWNER, "reader");
  assert.equal(notices(), 1);
  assert.equal(r.status, 200);
  assert.match(r.headers.get("Cache-Control"), /private, no-store/);
  assert.equal(r.headers.get("Referrer-Policy"), "no-referrer");
  assert.match(
    r.headers.get("Content-Security-Policy"),
    /frame-ancestors 'none'/,
  );
  const html = await r.text();
  assert.doesNotMatch(
    html,
    /<script|<iframe|googletagmanager|google-analytics/i,
  );
  assert.match(html, /reader@example.invalid/);
  assert.doesNotMatch(
    await (await visit(env.CRM_OWNER, "absent")).text(),
    /reader@example.invalid/,
  );
});

test("One owner-only notification per verified session with safe retry", async (t) => {
  const { sessionRecord, sendSessionNotices } =
    await import("../src/crm-notice.js");
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(readFileSync("migrations/0004_crm_access.sql", "utf8"));
  const stmt = (sql, ...args) => ({
    bind: (...params) => stmt(sql, ...params),
    run: () => db.prepare(sql).run(...args),
    all: () => ({ results: db.prepare(sql).all(...args) }),
  });
  const env = {
    QUARTERLY_DB: { prepare: stmt },
    ALERTS_FROM: "alerts@example.invalid",
    CRM_OWNER: "owner@example.invalid",
    RESEND_API_KEY: "test-only",
  };
  for (let i = 0; i < 2; i++)
    (await sessionRecord(env.QUARTERLY_DB, "example-auth-assertion")).run();
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, req) => {
    assert.equal(url, "https://api.resend.com/emails");
    assert.equal(req.redirect, "manual");
    assert.deepEqual(JSON.parse(req.body).to, [env.CRM_OWNER]);
    assert.doesNotMatch(JSON.stringify(req), /example-auth-assertion/);
    calls.push(req);
    return calls.length === 1
      ? new Response("", { status: 503 })
      : Response.json({ id: "provider-1" });
  });
  await assert.rejects(sendSessionNotices(env));
  await sendSessionNotices(env);
  assert.equal(calls.length, 1);
  db.exec("UPDATE crm_access_notice SET retry_at=0");
  await sendSessionNotices(env);
  await sendSessionNotices(env);
  assert.equal(calls.length, 2);
  assert.equal(
    calls[0].headers["Idempotency-Key"],
    calls[1].headers["Idempotency-Key"],
  );
  assert.equal(calls[0].body, calls[1].body);
  db.exec("UPDATE crm_access_notice SET seen=0");
  await sendSessionNotices(env);
  assert.equal(
    db.prepare("SELECT count(*) n FROM crm_access_notice").get().n,
    0,
  );
});

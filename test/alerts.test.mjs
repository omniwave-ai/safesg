import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { alertRequest, dispatchAlerts } from "../src/alerts.js";
import { origin } from "../src/alerts-mail.js";
const base = "2026-12-25.4",
  day = 86400,
  now = Date.parse("2026-12-26T04:00:00Z") / 1000;
const record = {
  id: "SG-9999",
  title: "Example A & B <test>",
  organisation: "Sample Retailer",
  summary: "Customer accounts <sample> were affected.",
  disclosed: "2026-12-26",
};
const post = (path, fields, headers = {}) =>
  new Request(origin + "/alerts/" + path, {
    method: "POST",
    headers: { origin, ...headers },
    body: new URLSearchParams(fields),
  });
function fixture(t) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec("PRAGMA foreign_keys=ON");
  for (const file of ["0001_quarterly", "0002_alerts", "0003_crm"])
    db.exec(readFileSync("migrations/" + file + ".sql", "utf8"));
  const run = (sql, ...p) => db.prepare(sql).run(...p);
  const rows = (sql) => db.prepare(sql).all();
  const statement = (sql, ...args) => ({
    bind: (...p) => statement(sql, ...p),
    first: async () => db.prepare(sql).get(...args),
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => ({ meta: run(sql, ...args) }),
  });
  const env = {
    ALERTS_ENABLED: "baseline",
    ALERTS_FROM: "news@example.invalid",
    RESEND_API_KEY: "fake",
    SIGNUP_LIMIT: { limit: async () => ({ success: true }) },
    QUARTERLY_DB: {
      prepare: statement,
      async batch(stmts) {
        db.exec("BEGIN");
        try {
          const result = [];
          for (const x of stmts) result.push(await x.run());
          db.exec("COMMIT");
          return result;
        } catch (e) {
          db.exec("ROLLBACK");
          throw e;
        }
      },
    },
  };
  let edition = base;
  const asset = {
    "/welcome.json": JSON.stringify([
      { id: "SG-0001", title: record.title, disclosed: record.disclosed },
    ]),
  };
  env.ASSETS = {
    fetch: async (req) => new Response(asset[new URL(req.url).pathname]),
  };
  function publish(version, ...records) {
    edition = version;
    const json = JSON.stringify({
      release: { version },
      records: [{ ...record, id: "SG-0001" }, ...records],
    });
    asset["/incidents.json"] = json;
    asset["/manifest.json"] = JSON.stringify({
      version,
      records: records.length + 1,
      sha256: {
        "incidents.json": createHash("sha256").update(json).digest("hex"),
      },
    });
  }
  publish(base);
  const calls = [];
  t.mock.method(Date, "now", () => now * 1000);
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(options.redirect, "manual");
    assert.equal(url, "https://api.resend.com/emails");
    calls.push({
      key: options.headers["Idempotency-Key"],
      mail: JSON.parse(options.body),
    });
    return Response.json({ id: "example-" + calls.length });
  });
  const request = (req) => alertRequest(req, env);
  const signup = (options = {}, headers = {}) =>
    request(
      post(
        "subscribe",
        { email: "Reader@EXAMPLE.invalid", consent: "alerts-v1", ...options },
        headers,
      ),
    );
  const status = async () =>
    (await request(new Request(origin + "/alerts/status"))).json();
  const tick = () => dispatchAlerts(env, edition);
  const seed = async () => {
    assert.equal((await tick()).status, "seeded");
    env.ALERTS_ENABLED = "true";
  };
  const confirm = async () => {
    await signup();
    await tick();
    assert.equal(
      rows("SELECT confirmed_at FROM alert_subscribers")[0].confirmed_at,
      now,
    );
  };
  return {
    env,
    asset,
    run,
    rows,
    calls,
    request,
    signup,
    status,
    tick,
    seed,
    confirm,
    publish,
  };
}
test("disabled by default, no public addresses, no subscription before baseline", async (t) => {
  const { env, signup, status, tick, rows, seed, calls } = fixture(t);
  delete env.ALERTS_ENABLED;
  assert.equal((await tick()).status, "disabled");
  assert.deepEqual(await status(), { enabled: false });
  env.ALERTS_ENABLED = "true";
  assert.equal((await signup()).status, 503);
  env.ALERTS_ENABLED = "baseline";
  await seed();
  assert.deepEqual(await status(), { enabled: true });
  for (const args of [
    { email: "not an address" },
    { email: "x@example.org\ncc:bad@example.org" },
    { consent: "quarterly-v1" },
  ])
    assert.equal((await signup(args)).status, 422);
  assert.equal((await signup({ website: "spam" })).status, 202);
  assert.equal(
    (await signup({}, { origin: "https://example.invalid" })).status,
    403,
  );
  assert.equal((await signup({ email: "a".repeat(3000) })).status, 413);
  env.SIGNUP_LIMIT.limit = async () => ({ success: false });
  assert.equal((await signup()).status, 429);
  assert.equal(rows("SELECT * FROM alert_subscribers").length, 0);
  assert.equal(calls.length, 0);
});
test("immediate activation, one welcome per address, no historical backfill, no amendment repeats", async (t) => {
  const { signup, seed, request, tick, calls, rows, publish, run } = fixture(t);
  run(
    "INSERT INTO quarterly_requests VALUES ('independent@example.org',1,'quarterly-v1',2)",
  );
  await seed();
  assert.deepEqual(await (await signup()).json(), { status: "received" });
  await signup();
  assert.equal(calls.length, 0);
  assert.equal((await tick()).accepted, 1);
  const mail = calls[0].mail;
  assert.deepEqual(mail.to, ["reader@example.invalid"]);
  assert.match(mail.html, /apple-touch-icon.png/);
  assert.match(mail.html, /You’re subscribed/);
  assert.match(mail.text, /incidents\/SG-0001/);
  assert.doesNotMatch(mail.html + mail.text, /confirm|expires|24 hours/i);
  assert.match(mail.headers["List-Unsubscribe"], /unsubscribe/);
  assert.equal(
    rows("SELECT confirmed_at FROM alert_subscribers")[0].confirmed_at,
    now,
  );
  assert.equal(
    rows("SELECT confirm_token FROM alert_subscribers")[0].confirm_token,
    null,
  );
  await signup();
  publish(
    "2026-12-25.6",
    record,
    { ...record, id: "SG-1000", disclosed: null },
    { ...record, id: "SG-1001", disclosed: "2026-12-19" },
  );
  assert.equal((await tick()).accepted, 1);
  const alert = calls[1].mail;
  assert.deepEqual(alert.to, ["reader@example.invalid"]);
  assert.match(alert.html, /A &amp; B &lt;test&gt;/);
  assert.match(alert.subject, /Sample Retailer/);
  assert.match(alert.html, /accounts &lt;sample&gt;/);
  assert.match(alert.text, /incidents\/SG-9999/);
  assert.equal(
    alert.headers["List-Unsubscribe-Post"],
    "List-Unsubscribe=One-Click",
  );
  publish("2026-12-25.7", { ...record, title: "Correction" });
  assert.equal((await tick()).queued, 0);
  await tick();
  assert.equal(calls.length, 2);
  const stop = alert.headers["List-Unsubscribe"].slice(1, -1);
  assert.equal((await request(new Request(stop))).status, 200);
  assert.equal(rows("SELECT * FROM alert_subscribers").length, 1);
  const unsub = new Request(stop, {
    method: "POST",
    body: new URLSearchParams({ "List-Unsubscribe": "One-Click" }),
  });
  assert.equal((await request(unsub)).status, 200);
  assert.equal(rows("SELECT * FROM alert_subscribers").length, 0);
  assert.equal(rows("SELECT * FROM alert_outbox").length, 0);
  assert.equal(rows("SELECT * FROM quarterly_requests").length, 1);
});
test("unknown delivery outcome retries the original message under one provider key", async (t) => {
  const { seed, confirm, calls, tick, publish, run, rows } = fixture(t);
  await seed();
  await confirm();
  publish("2026-12-25.5", record);
  const values = [];
  globalThis.fetch.mock.mockImplementation(async (url, options) => {
    values.push(options);
    if (values.length === 1) throw Error("lost");
    return Response.json({ id: "retry-ok" });
  });
  assert.equal((await tick()).deferred, 1);
  await tick();
  assert.equal(values.length, 1);
  run("UPDATE alert_outbox SET next_try=0");
  assert.equal((await tick()).accepted, 1);
  assert.equal(values[0].body, values[1].body);
  assert.equal(
    values[0].headers["Idempotency-Key"],
    values[1].headers["Idempotency-Key"],
  );
  assert.equal(
    rows("SELECT accepted_id FROM alert_outbox WHERE item='SG-9999'")[0]
      .accepted_id,
    "retry-ok",
  );
  run(
    "UPDATE alert_outbox SET first_try=?, next_try=0,accepted_id=NULL WHERE item='SG-9999'",
    now - day,
  );
  await tick();
  assert.equal(values.length, 2);
});
test("expired confirmation cannot enroll, damaged publication cannot advance baseline", async (t) => {
  const { seed, signup, rows, request, run, publish, tick, asset, calls } =
    fixture(t);
  await seed();
  await signup();
  const key = "a".repeat(32);
  run("UPDATE alert_subscribers SET confirmed_at=NULL,confirm_token=?", key);
  run("UPDATE alert_subscribers SET requested_at=?", now - day);
  assert.equal((await request(post("confirm", { token: key }))).status, 400);
  await tick();
  assert.equal(rows("SELECT * FROM alert_subscribers").length, 0);
  publish("2026-12-25.6", record);
  asset["/incidents.json"] += " ";
  assert.equal((await tick()).status, "unavailable");
  assert.equal(rows("SELECT version FROM alert_state")[0].version, base);
  assert.equal(calls.length, 0);
});
test("a paused subscription can still be removed and cancels queued mail", async (t) => {
  const { seed, confirm, calls, request, env, rows, publish, tick } =
    fixture(t);
  await seed();
  await confirm();
  globalThis.fetch.mock.mockImplementation(
    async () => new Response(null, { status: 429 }),
  );
  publish("2026-12-25.5", record);
  assert.equal((await tick()).limited, 1);
  const { stop_token } = rows("SELECT stop_token FROM alert_subscribers")[0];
  env.ALERTS_ENABLED = "false";
  const done = await request(post("unsubscribe", { token: stop_token }));
  assert.equal(done.status, 200);
  assert.equal(rows("SELECT * FROM alert_outbox").length, 0);
  env.ALERTS_ENABLED = "true";
  await tick();
  assert.equal(calls.length, 1);
});
test("the per-minute drain limits sends, isolates recipients and resumes unsent rows", async (t) => {
  const { seed, signup, calls, tick } = fixture(t);
  await seed();
  for (let i = 0; i < 11; i++)
    await signup({ email: "sample" + i + "@example.invalid" });
  assert.equal((await tick()).accepted, 10);
  assert.equal((await tick()).accepted, 1);
  assert.equal(calls.length, 11);
  assert.equal(new Set(calls.map((c) => c.key)).size, 11);
  assert.equal(new Set(calls.flatMap((c) => c.mail.to)).size, 11);
  assert(
    calls.every((c) => c.mail.to.length === 1 && !c.mail.cc && !c.mail.bcc),
  );
});
test("the built release seeds the complete register without any outbound calls", async (t) => {
  const { asset, env, rows, calls } = fixture(t);
  try {
    for (const name of ["manifest.json", "incidents.json"])
      asset["/" + name] = readFileSync("dist/" + name);
  } catch (e) {
    if (e.code === "ENOENT") return t.skip("Build the register first");
    throw e;
  }
  const manifest = JSON.parse(asset["/manifest.json"]);
  const report = await dispatchAlerts(env, manifest.version);
  assert.equal(report.baseline, manifest.records);
  assert.equal(rows("SELECT * FROM alert_seen").length, manifest.records);
  assert.equal(
    (await dispatchAlerts(env, manifest.version)).status,
    "already-seeded",
  );
  assert.equal(calls.length, 0);
});
test("native token forms accept reduced referrers while signups require the site origin", async (t) => {
  const { seed, signup, rows, request, run } = fixture(t);
  await seed();
  assert.equal((await signup({}, { origin: "null" })).status, 403);
  await signup();
  run(
    "UPDATE alert_subscribers SET confirmed_at=NULL,confirm_token=?",
    "b".repeat(32),
  );
  const { confirm_token, stop_token } = rows(
    "SELECT confirm_token,stop_token FROM alert_subscribers",
  )[0];
  const suppressed = { origin: "null", "sec-fetch-site": "same-origin" };
  const confirm = (headers) =>
    request(post("confirm", { token: confirm_token }, headers));
  assert.equal(
    (await confirm({ ...suppressed, "sec-fetch-site": "cross-site" })).status,
    403,
  );
  assert.equal((await confirm(suppressed)).status, 200);
  assert.equal(
    (await request(post("unsubscribe", { token: stop_token }, suppressed)))
      .status,
    200,
  );
  assert.equal(rows("SELECT * FROM alert_subscribers").length, 0);
});

test("a new publication already shown in the welcome digest is not sent twice", async (t) => {
  const { seed, signup, tick, publish, calls, asset } = fixture(t);
  await seed();
  asset["/welcome.json"] = JSON.stringify([record]);
  await signup();
  await signup({ email: "reader@example.invalid" });
  publish("2026-12-25.5", record);
  assert.equal((await tick()).accepted, 1);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].mail.subject, "Welcome to SafeSG breach alerts");
});

// One owner alert per verified Access application session. Never include the
// assertion, a visitor-supplied address, a search term or subscriber data.
export async function sessionRecord(db, token) {
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(token),
  );
  const key = Array.from(new Uint8Array(hash), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
  return db
    .prepare(
      "INSERT OR IGNORE INTO crm_access_notice(fingerprint,seen) VALUES(?,unixepoch())",
    )
    .bind(key);
}

export async function sendSessionNotices(env) {
  const db = env.QUARTERLY_DB;
  if (!db || !env.CRM_OWNER || !env.ALERTS_FROM || !env.RESEND_API_KEY) return;
  // Claim a bounded batch. Use an identical request on ambiguous retries.
  const { results } = await db
    .prepare(
      `UPDATE crm_access_notice
    SET attempts=attempts+1, retry_at=unixepoch()+min(3600,60*(1 << attempts))
    WHERE fingerprint IN (SELECT fingerprint FROM crm_access_notice
      WHERE provider IS NULL AND retry_at<=unixepoch() AND seen>unixepoch()-82800
      ORDER BY seen LIMIT 2)
    RETURNING fingerprint,seen`,
    )
    .all();
  for (const { fingerprint, seen } of results) {
    const when = new Date((seen + 28800) * 1000)
      .toISOString()
      .slice(0, 19)
      .replace("T", " ");
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
      headers: {
        Authorization: "Bearer " + env.RESEND_API_KEY,
        "Content-Type": "application/json",
        "Idempotency-Key": "crm-session/" + fingerprint,
      },
      body: JSON.stringify({
        from: "SafeSG <" + env.ALERTS_FROM + ">",
        to: [env.CRM_OWNER],
        subject: "SafeSG security · New subscriber dashboard session",
        text: `A verified session opened the SafeSG subscriber dashboard on ${when} Singapore time.\n\nIf this was you, no action is needed. You may also see this alert after renewing your session.\n\nIf you don’t recognise this activity, go directly to Cloudflare Zero Trust, revoke the user’s Access sessions and review the SafeSG CRM authentication log. Secure your sign-in email account as well.`,
      }),
    });
    const id = res.ok && (await res.json()).id;
    if (typeof id !== "string" || !id)
      throw Error("SafeSG owner notification not accepted");
    await db
      .prepare("UPDATE crm_access_notice SET provider=? WHERE fingerprint=?")
      .bind(id, fingerprint)
      .run();
  }
  await db
    .prepare("DELETE FROM crm_access_notice WHERE seen<unixepoch()-2592000")
    .run();
}

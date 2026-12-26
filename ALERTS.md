# SafeSG breach alerts

The hosted reader offers a separate, confirmed subscription. The local preview simulates signup. Keep Quarterly preferences independent. No import of existing subscribers.

## Activation after approval

1. Check the current release against the reviewed build. Run the website suite and the Worker dry run again if the edition has changed. Check the existing safesg-quarterly D1 schema and remote migration ledger first. Apply migrations/0002_alerts.sql once to the existing database using the project's migration process. Avoid replaying earlier migrations. Keep the alert flag off during setup.
2. Verify the sending domain and sender with [Resend](https://resend.com/docs/send-with-cloudflare-workers). Disable link and open tracking, verify DNS authentication, check daily and per-second limits, and configure bounce and complaint monitoring. Set RESEND_API_KEY as a sending-only Worker secret and ALERTS_FROM as a bare sender address. Keep credentials out of source and logs.
3. Set ALERTS_ENABLED to baseline for the first cron tick against the current published edition. Check `SELECT version, baseline_count FROM alert_state WHERE id=1` against manifest.json and the number of records in incidents.json. This records existing IDs silently. Never reset the seen table to replay a release.
4. Verify a controlled inbox in an isolated environment with approval for test sends. Check delivery, sender authentication, confirmation, one sample incident, retries, and unsubscribe. Verify provider suppression for bounced or complained addresses. No delivery webhook is installed here.
5. After approval, set ALERTS_ENABLED to true and verify /alerts/status and the hosted form. Preserve these settings across the editorial deployment process. To pause, set the flag to false. Unsubscribe remains available. Review unsent rows and any new editions before resuming.

## Operating limits

The one-minute job checks published assets. The collector runs separately every 15 minutes. Only new IDs with disclosure dates in the last seven Singapore calendar days, including today, qualify. Corrections, undated records, and historical backfills are skipped. The first confirmation link expires after 24 hours. The queue processes up to ten messages per tick including confirmations. Check capacity against the list size and provider quota before promotion.

Monitor Worker failures and aggregate queue counts. Provider acceptance does not establish inbox delivery. Avoid logging addresses, token URLs or API responses. Review failed messages before the seven-day cleanup. Retry attempts use the original idempotency key for up to 23 hours. Never manually replay accepted messages.

```sql
SELECT confirmed_at IS NOT NULL AS confirmed, count(*) FROM alert_subscribers GROUP BY 1;
SELECT accepted_id IS NOT NULL AS accepted, last_status, attempts, count(*), min(queued_at)
FROM alert_outbox GROUP BY 1,2,3;
```

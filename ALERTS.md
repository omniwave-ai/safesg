# SafeSG breach alerts

The hosted reader offers a separate, single opt-in subscription. The local preview simulates signup. Keep Quarterly preferences independent. No import of existing subscribers.

## Activation after approval

1. Check the current release against the reviewed build. Run the website suite and the Worker dry run again if the edition has changed. Check the existing safesg-quarterly D1 schema and remote migration ledger first. Apply migrations/0002_alerts.sql and migrations/0003_crm.sql once to the existing database using the project's migration process. Avoid replaying earlier migrations. Keep the alert flag off during setup.
2. Verify the sending domain and sender with [Resend](https://resend.com/docs/send-with-cloudflare-workers). Disable link and open tracking, verify DNS authentication, check daily and per-second limits, and configure bounce and complaint monitoring. Set RESEND_API_KEY as a sending-only Worker secret and ALERTS_FROM as a bare sender address. Keep credentials out of source and logs.
3. Set ALERTS_ENABLED to baseline for the first cron tick against the current published edition. Check `SELECT version, baseline_count FROM alert_state WHERE id=1` against manifest.json and the number of records in incidents.json. This records existing IDs silently. Never reset the seen table to replay a release.
4. Verify a controlled inbox in an isolated environment with approval for test sends. Check delivery, sender authentication, confirmation, one sample incident, retries, and unsubscribe. Verify provider suppression for bounced or complained addresses. Verify the signed delivery events in crm_events.
5. After approval, set ALERTS_ENABLED to true and verify /alerts/status and the hosted form. Preserve these settings across the editorial deployment process. To pause, set the flag to false. Unsubscribe remains available. Review unsent rows and any new editions before resuming.

## Operating limits

The one-minute job checks published assets. The collector runs separately every 15 minutes. Only new IDs with disclosure dates in the last seven Singapore calendar days, including today, qualify. Corrections, undated records, and historical backfills are skipped. Submitting the form activates breach alerts immediately. The legacy confirmed_at column records activation, not proof of inbox ownership. Each new subscriber receives one welcome email with the latest three published disclosures. The queue processes up to ten messages per tick including welcome messages. Check capacity against the list size and provider quota before promotion.

Monitor Worker failures and aggregate queue counts. Provider acceptance does not establish inbox delivery. Avoid logging addresses, token URLs or API responses. Review failed messages before the seven-day cleanup. Retry attempts use the original idempotency key for up to 23 hours. Never manually replay accepted messages.

```sql
SELECT confirmed_at IS NOT NULL AS confirmed, count(*) FROM alert_subscribers GROUP BY 1;
SELECT accepted_id IS NOT NULL AS accepted, last_status, attempts, count(*), min(queued_at)
FROM alert_outbox GROUP BY 1,2,3;
```

## Private subscriber reporting

The owner dashboard lives at /crm behind Cloudflare Access. Configure CRM_OWNER and CRM_AUD as secrets for the Access application. Never expose the D1 binding, raw webhook contents, confirmation tokens or unsubscribe tokens in a report. Only the live subscription stores the address. Removal keeps pseudonymous message IDs, dates, reason and source for reporting. The seven-day cleanup applies to the queue only.

Use the authenticated Wrangler CLI from this repository to answer subscriber questions with fresh production data. Set WRANGLER to the installed binary if it is outside PATH. The following commands are read-only.

    node scripts/crm.mjs health
    node scripts/crm.mjs summary
    node scripts/crm.mjs activity
    node scripts/crm.mjs campaigns
    node scripts/crm.mjs people "pending"

The people command also accepts a partial address, status or source and limits results to 100. Prefer counts unless the owner asks for identities. Dates are Singapore time except latest_queue, which is Unix time. Report active subscriptions separately from pending requests. Quarterly requests have no automated Resend delivery pipeline. Do not infer delivery from API acceptance, a read from delivery, or unsubscribe causation from the last message.

Resend posts seven email lifecycle events to /alerts/events. Configure RESEND_WEBHOOK_SECRET on the Worker. Verify the signature, discard other senders and store only the event ID, message ID, type and timestamp. Opens and clicks are excluded. Delivery events join to the queue history by provider message ID, including when events arrive first. Inspect suppression and complaint handling in Resend. Check delivery failures with crm_delivery and compare with the Resend dashboard.

## Subscriber dashboard access notices

Apply 0004_crm_access.sql before deploying the Worker. Each verified owner session that reaches /crm adds a single notification for CRM_OWNER. The minute job uses the existing sender and retries provider failures for up to 23 hours with a stable idempotency key. A renewed Access assertion can trigger another notification. No subscriber information or raw authentication token is included. Session fingerprints and provider references expire after 30 days. Cloudflare Access authentication logs cover denials before the Worker. Review these separately if an unexpected alert arrives. Check the queue with `node scripts/crm.mjs security`.

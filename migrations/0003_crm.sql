-- Only the live subscription holds an address. Keep dates and anonymous counts after removal.
ALTER TABLE alert_subscribers ADD COLUMN source TEXT NOT NULL DEFAULT 'Website';
CREATE TABLE crm_history (
  subscriber TEXT PRIMARY KEY, requested_at INTEGER NOT NULL, confirmed_at INTEGER,
  removed_at INTEGER NOT NULL, source TEXT NOT NULL, reason TEXT NOT NULL
) STRICT;
CREATE TRIGGER crm_remove BEFORE DELETE ON alert_subscribers BEGIN
 INSERT INTO crm_history VALUES(OLD.id,OLD.requested_at,OLD.confirmed_at,unixepoch(),OLD.source,
 CASE WHEN OLD.confirmed_at IS NULL AND OLD.requested_at<=unixepoch()-86400 THEN 'Expired' ELSE 'Unsubscribed' END);
END;
CREATE TABLE crm_mail (
 subscriber TEXT NOT NULL,item TEXT NOT NULL,queued_at INTEGER NOT NULL,
 attempted_at INTEGER,provider TEXT UNIQUE,attempts INTEGER NOT NULL DEFAULT 0,
 last_status INTEGER, PRIMARY KEY(subscriber,item)
) STRICT;
INSERT INTO crm_mail SELECT subscriber,item,queued_at,first_try,accepted_id,attempts,last_status FROM alert_outbox;
CREATE TRIGGER crm_enqueue AFTER INSERT ON alert_outbox BEGIN
 INSERT INTO crm_mail(subscriber,item,queued_at) VALUES(NEW.subscriber,NEW.item,NEW.queued_at);
END;
CREATE TRIGGER crm_update AFTER UPDATE ON alert_outbox BEGIN
 UPDATE crm_mail SET attempted_at=NEW.first_try,provider=NEW.accepted_id,attempts=NEW.attempts,last_status=NEW.last_status
 WHERE subscriber=NEW.subscriber AND item=NEW.item;
END;
CREATE TABLE crm_events(event TEXT PRIMARY KEY,provider TEXT NOT NULL,kind TEXT NOT NULL,occurred INTEGER NOT NULL) STRICT;
CREATE INDEX crm_event_mail ON crm_events(provider,occurred DESC);
CREATE INDEX crm_recent ON crm_mail(subscriber,queued_at DESC);
CREATE VIEW crm_delivery AS
 SELECT m.*,COALESCE((SELECT kind FROM crm_events e WHERE e.provider=m.provider
 ORDER BY CASE WHEN kind='complained' THEN 3 WHEN kind IN ('bounced','suppressed','failed') THEN 2 WHEN kind='delivered' THEN 1 ELSE 0 END DESC,occurred DESC LIMIT 1),
 CASE WHEN provider IS NOT NULL THEN 'accepted' WHEN attempts>=6 THEN 'failed'
 WHEN NOT EXISTS(SELECT 1 FROM alert_outbox o WHERE o.subscriber=m.subscriber AND o.item=m.item) THEN 'cancelled'
 WHEN attempted_at<=unixepoch()-82800 THEN 'expired'
 WHEN last_status IS NOT NULL THEN 'retrying' WHEN attempts>0 THEN 'sending' ELSE 'queued' END) AS status
 FROM crm_mail m;
CREATE VIEW crm_people AS
 SELECT 'Alerts' AS list,email,requested_at,confirmed_at,source,
 CASE WHEN confirmed_at IS NULL THEN 'Pending' ELSE 'Confirmed' END AS subscription,
 (SELECT status FROM crm_delivery WHERE subscriber=s.id ORDER BY queued_at DESC,item ASC LIMIT 1) AS latest,
 (SELECT max(attempted_at) FROM crm_mail WHERE subscriber=s.id) AS last_attempt,
 (SELECT max(occurred) FROM crm_events e JOIN crm_mail m ON m.provider=e.provider WHERE m.subscriber=s.id AND e.kind='sent') AS last_sent,
 NULL AS removed_at
 FROM alert_subscribers s
 UNION ALL SELECT 'Quarterly',email,requested_at,confirmed_at,'Quarterly',CASE WHEN confirmed_at IS NULL THEN 'Pending' ELSE 'Confirmed' END,NULL,NULL,NULL,NULL FROM quarterly_requests
 UNION ALL SELECT 'Alerts',NULL,requested_at,confirmed_at,source,reason,NULL,NULL,NULL,removed_at FROM crm_history;
CREATE VIEW crm_campaigns AS SELECT item, COUNT(*) recipients,
 SUM(provider IS NOT NULL) accepted, SUM(status='delivered') delivered,
 SUM(status='bounced') bounced,SUM(status='complained') complained,SUM(status='failed') failed,
 SUM(status='suppressed') suppressed,SUM(status='delivery_delayed') delayed,
 SUM(EXISTS(SELECT 1 FROM crm_events e WHERE e.provider=m.provider AND kind='sent')) sent,
 SUM(EXISTS(SELECT 1 FROM crm_history h WHERE h.subscriber=m.subscriber AND reason='Unsubscribed' AND m.provider IS NOT NULL AND m.queued_at=(SELECT MAX(queued_at) FROM crm_mail x WHERE x.subscriber=m.subscriber AND x.provider IS NOT NULL))) unsubscribed_after,
 MAX(queued_at) latest_queue FROM crm_delivery m GROUP BY item;

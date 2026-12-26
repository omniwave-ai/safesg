-- No import from Quarterly. All timestamps are Unix seconds.
CREATE TABLE IF NOT EXISTS alert_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  version TEXT NOT NULL,
  baseline_count INTEGER NOT NULL,
  baseline_at INTEGER NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS alert_seen (
  incident TEXT PRIMARY KEY,
  first_version TEXT NOT NULL,
  seen_at INTEGER NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS alert_subscribers (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE COLLATE NOCASE NOT NULL,
  consent TEXT NOT NULL CHECK (consent = 'alerts-v1'),
  requested_at INTEGER NOT NULL,
  confirmed_at INTEGER,
  confirm_token TEXT UNIQUE,
  stop_token TEXT UNIQUE NOT NULL,
  CHECK ((confirmed_at IS NULL) = (confirm_token IS NOT NULL)),
  CHECK (confirmed_at IS NULL OR confirmed_at >= requested_at)
) STRICT;
CREATE INDEX IF NOT EXISTS alert_expiry ON alert_subscribers(requested_at)
  WHERE confirmed_at IS NULL;

-- One row per recipient per new incident. Never copy addresses into the queue.
-- A completed or expired row can be removed because alert_seen is permanent.
CREATE TABLE IF NOT EXISTS alert_outbox (
  subscriber TEXT NOT NULL REFERENCES alert_subscribers(id) ON DELETE CASCADE,
  item TEXT NOT NULL,
  headline TEXT,
  summary TEXT,
  disclosed TEXT,
  queued_at INTEGER NOT NULL,
  next_try INTEGER NOT NULL,
  first_try INTEGER,
  attempts INTEGER NOT NULL DEFAULT 0,
  accepted_id TEXT,
  last_status INTEGER,
  PRIMARY KEY (subscriber, item)
) STRICT;
CREATE INDEX IF NOT EXISTS alert_pending ON alert_outbox(next_try,queued_at)
  WHERE accepted_id IS NULL;

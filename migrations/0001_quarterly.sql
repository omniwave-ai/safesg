-- Private operational data. Never copy a subscriber row into the public register.
CREATE TABLE IF NOT EXISTS quarterly_requests (
  email TEXT PRIMARY KEY COLLATE NOCASE NOT NULL,
  requested_at INTEGER NOT NULL,
  consent TEXT NOT NULL,
  confirmed_at INTEGER,
  CHECK (length(email) BETWEEN 5 AND 254),
  CHECK (confirmed_at IS NULL OR confirmed_at >= requested_at)
) STRICT;
CREATE INDEX IF NOT EXISTS quarterly_expiry ON quarterly_requests(requested_at)
  WHERE confirmed_at IS NULL;

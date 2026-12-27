-- Keep only a one-way session fingerprint, time and delivery state. No access tokens.
CREATE TABLE crm_access_notice (
  fingerprint TEXT PRIMARY KEY, seen INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
  retry_at INTEGER NOT NULL DEFAULT 0, provider TEXT UNIQUE
) STRICT;
CREATE INDEX crm_notice_waiting ON crm_access_notice(retry_at) WHERE provider IS NULL;

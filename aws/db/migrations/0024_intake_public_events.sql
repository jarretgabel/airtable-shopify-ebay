-- Accepted public intake submissions, for per-IP, per-email and site-wide rate limits.
-- IPs and emails are stored only as keyed hashes. Rows older than 2 days are pruned on insert.
CREATE TABLE IF NOT EXISTS intake_public_events (
  id         bigserial PRIMARY KEY,
  at         timestamptz NOT NULL DEFAULT now(),
  ip_hash    text NOT NULL,
  email_hash text
);
CREATE INDEX IF NOT EXISTS intake_public_events_at_idx ON intake_public_events (at DESC);
CREATE INDEX IF NOT EXISTS intake_public_events_ip_at_idx ON intake_public_events (ip_hash, at DESC);
CREATE INDEX IF NOT EXISTS intake_public_events_email_at_idx ON intake_public_events (email_hash, at DESC);

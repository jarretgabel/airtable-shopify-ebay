-- Photo upload links handed out by the public intake form, for per-IP and site-wide limits.
-- IPs are stored only as keyed hashes. Rows older than 2 days are pruned on insert.
CREATE TABLE IF NOT EXISTS intake_photo_upload_events (
  id      bigserial PRIMARY KEY,
  at      timestamptz NOT NULL DEFAULT now(),
  ip_hash text NOT NULL,
  photos  integer NOT NULL
);
CREATE INDEX IF NOT EXISTS intake_photo_upload_events_at_idx ON intake_photo_upload_events (at DESC);

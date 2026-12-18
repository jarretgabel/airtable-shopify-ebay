-- Which site an issue is for. Existing issues are backfilled to Signal Path (this tool).
-- The default stays so code deployed before this change keeps working; the API, form, script and assistant all require a site.
ALTER TABLE issues ADD COLUMN IF NOT EXISTS site text NOT NULL DEFAULT 'signal_path'
  CHECK (site IN ('rav', 'stereo_buyers', 'signal_path'));
CREATE INDEX IF NOT EXISTS issues_site_idx ON issues (site, status);

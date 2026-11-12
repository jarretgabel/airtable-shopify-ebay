-- Keep separate Search Console service accounts for each SEO site.
ALTER TABLE seo_gsc_credentials RENAME TO seo_gsc_credentials_legacy;

CREATE TABLE seo_gsc_credentials (
  site text PRIMARY KEY CHECK (site IN ('resolutionav', 'stereobuyers')),
  client_email text NOT NULL,
  private_key text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO seo_gsc_credentials (site, client_email, private_key, updated_at)
SELECT 'resolutionav', client_email, private_key, updated_at
FROM seo_gsc_credentials_legacy;

DROP TABLE seo_gsc_credentials_legacy;

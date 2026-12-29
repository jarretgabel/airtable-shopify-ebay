-- CRM (tracker #78): what staff type on a contact's profile.
-- The seller sync (normalizeApply.ts) rewrites phone, location and alternate_emails from the intake forms, so staff
-- entries get their own columns. The sync never writes these, or `name`.

-- Someone can be reached by phone only.
ALTER TABLE contacts ALTER COLUMN email DROP NOT NULL;

ALTER TABLE contacts
  ADD COLUMN first_name        text,
  ADD COLUMN last_name         text,
  ADD COLUMN company           text,
  ADD COLUMN mobile_phone      text,
  ADD COLUMN office_phone      text,
  ADD COLUMN types             text[] NOT NULL DEFAULT '{}' CHECK (types <@ ARRAY['seller', 'buyer', 'vendor']),
  ADD COLUMN profile_saved_by  text,
  -- Null until staff save the profile.
  ADD COLUMN profile_saved_at  timestamptz,
  ADD CHECK (num_nonnulls(email, mobile_phone, office_phone) > 0);

-- The number to call: what staff saved, or the intake form's number until they do.
ALTER TABLE contacts ADD COLUMN best_phone text
  GENERATED ALWAYS AS (CASE WHEN profile_saved_at IS NULL THEN phone ELSE coalesce(mobile_phone, office_phone) END) STORED;

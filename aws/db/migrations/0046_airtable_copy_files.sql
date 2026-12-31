-- Photos and documents of the Quote Requests in airtable_copy, copied to the media bucket (tracker #110).
-- Links to its request by base, table and record ID. No foreign key: airtable_copy drops a request once the app has it.
CREATE TABLE IF NOT EXISTS airtable_copy_files (
  attachment_id text PRIMARY KEY,
  base_id       text NOT NULL,
  table_id      text NOT NULL,
  record_id     text NOT NULL,
  -- Which Airtable field held it (each item on a request has its own), and its place there.
  field_name    text NOT NULL,
  position      integer NOT NULL,
  filename      text NOT NULL,
  content_type  text NOT NULL,
  bytes         bigint NOT NULL,
  s3_key        text NOT NULL UNIQUE,
  -- A JPG to show instead, for iPhone photos most browsers can't open.
  view_key      text UNIQUE,
  copied_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS airtable_copy_files_record_idx ON airtable_copy_files (base_id, table_id, record_id);

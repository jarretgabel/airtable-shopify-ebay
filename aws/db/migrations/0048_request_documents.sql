-- PDFs, spreadsheets and other non-photo files sellers attach to quote requests (tracker #112).
-- Kept by request, not by item: a list of gear covers every item on the request.
CREATE TABLE IF NOT EXISTS request_documents (
  -- The JotForm submission without its -slotN part.
  submission_id text NOT NULL,
  -- Hash of the file's link, so a webhook that runs twice saves it once.
  source_id     text NOT NULL,
  filename      text NOT NULL,
  content_type  text NOT NULL,
  bytes         bigint NOT NULL,
  s3_key        text NOT NULL UNIQUE,
  created_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (submission_id, source_id)
);

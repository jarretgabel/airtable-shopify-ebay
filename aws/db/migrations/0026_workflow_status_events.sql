-- Every Workflow Status change on a record, in order, written in the same transaction as the record update.
-- Postgres only: there is no matching Airtable field. Unlike item_status_history (one row per status),
-- repeat visits to a stage and backward moves are kept. from_status is NULL when a record is created.
CREATE TABLE IF NOT EXISTS workflow_status_events (
  id                bigserial   PRIMARY KEY,
  base_id           text        NOT NULL,
  table_id          text        NOT NULL,
  record_id         text        NOT NULL,
  from_status       text,
  to_status         text,
  changed_at        timestamptz NOT NULL DEFAULT now(),
  changed_by        text,
  changed_by_email  text
);

CREATE INDEX IF NOT EXISTS workflow_status_events_record_idx
  ON workflow_status_events (base_id, table_id, record_id, changed_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS workflow_status_events_to_status_idx
  ON workflow_status_events (to_status, changed_at DESC);

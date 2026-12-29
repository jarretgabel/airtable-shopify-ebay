-- CRM (tracker #86): each merge, with exactly what it moved, so Undo can put it back.
CREATE TABLE crm_contact_merges (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  kept_id     uuid        NOT NULL REFERENCES contacts (id) ON DELETE RESTRICT,
  merged_id   uuid        NOT NULL REFERENCES contacts (id) ON DELETE RESTRICT,
  -- Table name -> ids of the rows that moved to the kept contact.
  moved       jsonb       NOT NULL,
  -- Column -> { from, to } for the blanks on the kept contact that were filled.
  filled      jsonb       NOT NULL,
  merged_by   text        NOT NULL,
  merged_at   timestamptz NOT NULL DEFAULT now(),
  undone_by   text,
  undone_at   timestamptz,
  CHECK (kept_id <> merged_id),
  CHECK ((undone_at IS NULL) = (undone_by IS NULL))
);
-- A contact is merged into one other at a time.
CREATE UNIQUE INDEX crm_contact_merges_live_idx ON crm_contact_merges (merged_id) WHERE undone_at IS NULL;
CREATE INDEX crm_contact_merges_recent_idx ON crm_contact_merges (merged_at DESC) WHERE undone_at IS NULL;

-- Pairs the team said are two different people. A key is c:<contact id>, or b:<buyer key> for someone known only from orders.
CREATE TABLE crm_not_duplicates (
  key_a       text        NOT NULL,
  key_b       text        NOT NULL,
  marked_by   text        NOT NULL,
  marked_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (key_a, key_b),
  CHECK (key_a < key_b)
);

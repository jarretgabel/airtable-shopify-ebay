-- CRM (tracker #82, #88, #89): pickups, trade-ins, and questions logged in the Inbox.
-- Human-entered data that exists only in Postgres. Rows are closed or cancelled, never deleted.

CREATE TABLE crm_pickups (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id   uuid        REFERENCES contacts (id) ON DELETE RESTRICT,
  -- Who it is when they aren't a contact yet.
  person_name  text,
  phone        text,
  address      text        NOT NULL,
  day          date,
  time_window  text,
  items        text        NOT NULL,
  crew         text,
  status       text        NOT NULL CHECK (status IN ('requested', 'scheduled', 'done', 'cancelled')),
  notes        text,
  created_by   text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_by   text,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(contact_id, person_name) > 0),
  CHECK (status <> 'scheduled' OR day IS NOT NULL)
);
CREATE INDEX crm_pickups_contact_idx ON crm_pickups (contact_id) WHERE contact_id IS NOT NULL;

CREATE TABLE crm_trade_ins (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id        uuid        REFERENCES contacts (id) ON DELETE RESTRICT,
  person_name       text,
  trading_in        text        NOT NULL,
  toward            text,
  offer_cents       integer     CHECK (offer_cents >= 0),
  stage             text        NOT NULL CHECK (stage IN ('requested', 'evaluating', 'offered', 'accepted', 'declined')),
  stage_changed_at  timestamptz NOT NULL DEFAULT now(),
  owner             text,
  notes             text,
  created_by        text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_by        text,
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(contact_id, person_name) > 0),
  CHECK (stage NOT IN ('offered', 'accepted') OR offer_cents IS NOT NULL)
);
CREATE INDEX crm_trade_ins_contact_idx ON crm_trade_ins (contact_id) WHERE contact_id IS NOT NULL;

-- Someone who asks a question often isn't a contact yet, so keep what they left.
ALTER TABLE inquiries
  ADD COLUMN from_name   text,
  ADD COLUMN from_email  text,
  ADD COLUMN from_phone  text,
  ADD COLUMN created_by  text,
  ADD COLUMN updated_by  text,
  ADD COLUMN updated_at  timestamptz NOT NULL DEFAULT now();

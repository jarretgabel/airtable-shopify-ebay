-- CRM Stage 6 (tracker #96): saved replies (#85), the want list (#87), who was asked for a review (#84) and vendors (#90).
-- Human-entered data that exists only in Postgres; nothing here is rebuilt from `records`. Changes are kept in crm_audit_log.

-- The starter replies live in the app. One gets a row, under its starter_key, the first time someone edits or removes it.
CREATE TABLE crm_saved_replies (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  starter_key  text        UNIQUE,
  title        text        NOT NULL,
  category     text        NOT NULL CHECK (category IN ('buying', 'selling-to-us', 'shipping', 'general')),
  subject      text        NOT NULL DEFAULT '',
  body         text        NOT NULL,
  removed      boolean     NOT NULL DEFAULT false,
  created_by   text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_by   text,
  updated_at   timestamptz NOT NULL DEFAULT now()
);

-- A customer waiting for a piece: a saved contact, or a name with a phone number or email.
CREATE TABLE crm_wants (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id       uuid        REFERENCES contacts (id) ON DELETE RESTRICT,
  person_name      text,
  email            text,
  phone            text,
  brand            text        NOT NULL,
  model            text,
  category         text,
  max_price_cents  integer     CHECK (max_price_cents >= 0),
  notes            text,
  status           text        NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'told', 'closed')),
  created_by       text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_by       text,
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CHECK (contact_id IS NOT NULL OR (person_name IS NOT NULL AND (email IS NOT NULL OR phone IS NOT NULL)))
);
CREATE INDEX crm_wants_contact_idx ON crm_wants (contact_id) WHERE contact_id IS NOT NULL;

-- One row per buyer ever asked for a Google review, by lower-case email. The app sends nothing: a person marks it.
CREATE TABLE crm_review_requests (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  email        text        NOT NULL UNIQUE CHECK (email = lower(email)),
  person_name  text,
  item         text,
  asked        boolean     NOT NULL DEFAULT true,
  created_by   text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_by   text,
  updated_at   timestamptz NOT NULL DEFAULT now()
);

-- The companies RAV buys from or works with.
CREATE TABLE crm_vendors (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  name            text        NOT NULL,
  kind            text        NOT NULL CHECK (kind IN ('distributor', 'brand', 'service')),
  website         text,
  account_number  text,
  terms           text,
  contact_name    text,
  contact_email   text,
  contact_phone   text,
  brands          text[]      NOT NULL DEFAULT '{}',
  notes           text,
  created_by      text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_by      text,
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX crm_vendors_name_key ON crm_vendors (lower(name));

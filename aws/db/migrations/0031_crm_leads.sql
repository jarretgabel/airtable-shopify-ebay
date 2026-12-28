-- CRM Stage 1 (tracker #96): leads, their notes and photos, status history and the lists the team can edit.
-- Human-entered data that exists only in Postgres; nothing here is rebuilt from `records`. Rows are archived, never deleted.

-- One row per lead someone has worked on. A quote request with no row is "new", so there is nothing to backfill.
CREATE TABLE crm_leads (
  id                 uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  status             text        NOT NULL DEFAULT 'new'
                     CHECK (status IN ('new', 'working', 'follow-up-1', 'follow-up-2', 'unqualified', 'converted')),
  reason             text,
  status_changed_at  timestamptz NOT NULL DEFAULT now(),
  contact_id         uuid        REFERENCES contacts (id) ON DELETE RESTRICT,
  owner_email        text,
  -- Only for a lead typed in by hand; a quote request keeps these on its items.
  by_hand            boolean     NOT NULL DEFAULT false,
  title              text,
  person_name        text,
  email              text,
  phone              text,
  zip_code           text,
  source             text,
  zendesk_id         text        UNIQUE,
  created_by         text,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_by         text,
  updated_at         timestamptz NOT NULL DEFAULT now(),
  archived_at        timestamptz,
  CHECK (status <> 'unqualified' OR reason IS NOT NULL),
  CHECK (NOT by_hand OR title IS NOT NULL)
);
CREATE INDEX crm_leads_status_idx ON crm_leads (status, status_changed_at);
CREATE INDEX crm_leads_contact_idx ON crm_leads (contact_id) WHERE contact_id IS NOT NULL;

-- The quote request items a lead is about. The screens group items by Pick Up ID, which can be added or changed later,
-- so the lead is tied to the items and its current key is worked out when it is read.
CREATE TABLE crm_lead_items (
  base_id    text NOT NULL,
  table_id   text NOT NULL,
  record_id  text NOT NULL,
  lead_id    uuid NOT NULL REFERENCES crm_leads (id) ON DELETE CASCADE,
  PRIMARY KEY (base_id, table_id, record_id)
);
CREATE INDEX crm_lead_items_lead_idx ON crm_lead_items (lead_id);

-- Every status change on a lead or deal, written in the same transaction as the change.
CREATE TABLE crm_status_events (
  id           bigserial   PRIMARY KEY,
  entity       text        NOT NULL CHECK (entity IN ('lead', 'deal')),
  entity_id    uuid        NOT NULL,
  from_status  text,
  to_status    text        NOT NULL,
  reason       text,
  changed_at   timestamptz NOT NULL DEFAULT now(),
  changed_by   text
);
CREATE INDEX crm_status_events_entity_idx ON crm_status_events (entity, entity_id, changed_at DESC);
CREATE INDEX crm_status_events_changed_idx ON crm_status_events (changed_at);

-- Who changed what on CRM rows. Separate from audit_log, which is keyed by base, table and record id and read by the archive job.
CREATE TABLE crm_audit_log (
  id         bigserial   PRIMARY KEY,
  at         timestamptz NOT NULL DEFAULT now(),
  entity     text        NOT NULL,
  entity_id  text        NOT NULL,
  op         text        NOT NULL CHECK (op IN ('create', 'update')),
  fields     jsonb       NOT NULL DEFAULT '{}'::jsonb,
  by_email   text
);
CREATE INDEX crm_audit_log_entity_idx ON crm_audit_log (entity, entity_id, at DESC);

-- Photos the team adds. Files live under crm/ in the media bucket and are only reached through short-lived signed links.
CREATE TABLE crm_images (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id       uuid        NOT NULL REFERENCES crm_leads (id) ON DELETE RESTRICT,
  storage_key   text        NOT NULL UNIQUE,
  filename      text        NOT NULL,
  content_type  text        NOT NULL,
  size_bytes    integer     NOT NULL,
  uploaded_by   text,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX crm_images_lead_idx ON crm_images (lead_id, created_at);

-- The lists the team edits in CRM settings. Until a list is saved the app uses its built-in one.
CREATE TABLE crm_options (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  kind             text        NOT NULL
                   CHECK (kind IN ('lead-reason', 'deal-lost-reason', 'deal-unqualified-reason', 'source', 'deal-stage')),
  value            text        NOT NULL,
  position         integer     NOT NULL,
  follow_up_days   integer     CHECK (follow_up_days BETWEEN 1 AND 365),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_by       text,
  updated_at       timestamptz NOT NULL DEFAULT now(),
  archived_at      timestamptz,
  UNIQUE (kind, value),
  CHECK ((kind = 'deal-stage') = (follow_up_days IS NOT NULL))
);

-- A note or call can be about a lead who isn't a contact yet.
ALTER TABLE interactions
  ALTER COLUMN contact_id DROP NOT NULL,
  ADD COLUMN lead_id   uuid    REFERENCES crm_leads (id) ON DELETE RESTRICT,
  ADD COLUMN important boolean NOT NULL DEFAULT false,
  ADD COLUMN mentions  text[]  NOT NULL DEFAULT '{}',
  ADD CONSTRAINT interactions_about_check CHECK (contact_id IS NOT NULL OR lead_id IS NOT NULL);
CREATE INDEX interactions_lead_idx ON interactions (lead_id, occurred_at DESC) WHERE lead_id IS NOT NULL;

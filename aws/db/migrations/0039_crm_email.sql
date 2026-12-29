-- CRM Stage 5 (tracker #62, #66, #70): the mailboxes the app reads, their conversations and messages.
-- The mail itself stays in Gmail. Read and archived here are the team's own marks and never change the mailbox.

CREATE TABLE crm_mailboxes (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  address         text        NOT NULL CHECK (address = lower(btrim(address)) AND address LIKE '%_@_%'),
  label           text,
  status          text        NOT NULL DEFAULT 'off' CHECK (status IN ('connected', 'needs-attention', 'off')),
  -- Everything received up to here has been saved.
  synced_through  timestamptz,
  last_synced_at  timestamptz,
  last_error      text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (address)
);

CREATE TABLE crm_email_threads (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  mailbox_id       uuid        NOT NULL REFERENCES crm_mailboxes (id) ON DELETE RESTRICT,
  external_id      text        NOT NULL,
  subject          text,
  snippet          text,
  -- The customer. Their contact is looked up by this address when the list is read, so contacts added later still match.
  person_name      text,
  person_email     text,
  deal_id          uuid        REFERENCES crm_deals (id) ON DELETE RESTRICT,
  unread           boolean     NOT NULL DEFAULT false,
  last_message_at  timestamptz NOT NULL,
  last_direction   text        NOT NULL CHECK (last_direction IN ('in', 'out')),
  archived_at      timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_by       text,
  updated_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (mailbox_id, external_id)
);
CREATE INDEX crm_email_threads_live_idx ON crm_email_threads (last_message_at DESC) WHERE archived_at IS NULL;
CREATE INDEX crm_email_threads_deal_idx ON crm_email_threads (deal_id) WHERE deal_id IS NOT NULL;

CREATE TABLE crm_email_messages (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id     uuid        NOT NULL REFERENCES crm_email_threads (id) ON DELETE CASCADE,
  external_id   text        NOT NULL,
  direction     text        NOT NULL CHECK (direction IN ('in', 'out')),
  from_name     text,
  from_address  text,
  to_addresses  text[]      NOT NULL DEFAULT '{}',
  cc_addresses  text[]      NOT NULL DEFAULT '{}',
  body          text,
  sent_at       timestamptz NOT NULL,
  -- Names and sizes only: [{ id, filename, sizeBytes }]. The files stay in Gmail.
  attachments   jsonb       NOT NULL DEFAULT '[]',
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (thread_id, external_id)
);
CREATE INDEX crm_email_messages_thread_idx ON crm_email_messages (thread_id, sent_at);

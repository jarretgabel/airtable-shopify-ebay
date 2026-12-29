-- CRM Stage 2 (tracker #96): deals, the gear they are about, and notes, photos and follow-ups on a deal.
-- Human-entered data that exists only in Postgres. Rows are archived, never deleted.

CREATE TABLE crm_deals (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  track             text        NOT NULL,
  stage             text        NOT NULL,
  stage_changed_at  timestamptz NOT NULL DEFAULT now(),
  close_reason      text,
  title             text        NOT NULL,
  value_cents       integer     CHECK (value_cents >= 0),
  expected_on       date,
  contact_id        uuid        REFERENCES contacts (id) ON DELETE RESTRICT,
  -- Who it is with when they aren't a contact yet.
  person_name       text,
  email             text,
  phone             text,
  lead_id           uuid        REFERENCES crm_leads (id) ON DELETE RESTRICT,
  inquiry_id        uuid        REFERENCES inquiries (id) ON DELETE RESTRICT,
  owner_email       text,
  next_step         text,
  source            text,
  notes             text,
  zendesk_id        text        UNIQUE,
  created_by        text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_by        text,
  updated_at        timestamptz NOT NULL DEFAULT now(),
  archived_at       timestamptz,
  CONSTRAINT crm_deals_stage_check CHECK (
    (track = 'buy' AND stage IN ('potential', 'quote-sent', 'follow-up-1', 'follow-up-2', 'follow-up-3', 'follow-up-4', 'follow-up-5',
                                 'accepted', 'scheduled', 'picked-up', 'won', 'unqualified', 'lost'))
    OR (track = 'sell' AND stage IN ('new', 'contacted', 'quoted', 'won', 'lost'))
  ),
  CONSTRAINT crm_deals_reason_check CHECK (stage NOT IN ('unqualified', 'lost') OR close_reason IS NOT NULL)
);
CREATE INDEX crm_deals_stage_idx ON crm_deals (track, stage);
CREATE INDEX crm_deals_contact_idx ON crm_deals (contact_id) WHERE contact_id IS NOT NULL;
-- A lead becomes one deal.
CREATE UNIQUE INDEX crm_deals_lead_idx ON crm_deals (lead_id) WHERE lead_id IS NOT NULL AND archived_at IS NULL;

-- The quote request items a deal is about, by workflow record id.
CREATE TABLE crm_deal_items (
  deal_id    uuid NOT NULL REFERENCES crm_deals (id) ON DELETE CASCADE,
  record_id  text NOT NULL,
  PRIMARY KEY (deal_id, record_id)
);

-- A photo belongs to one lead or one deal.
ALTER TABLE crm_images
  ALTER COLUMN lead_id DROP NOT NULL,
  ADD COLUMN deal_id uuid REFERENCES crm_deals (id) ON DELETE RESTRICT,
  ADD CONSTRAINT crm_images_about_check CHECK (num_nonnulls(lead_id, deal_id) = 1);
CREATE INDEX crm_images_deal_idx ON crm_images (deal_id, created_at) WHERE deal_id IS NOT NULL;

ALTER TABLE interactions
  ADD COLUMN deal_id uuid REFERENCES crm_deals (id) ON DELETE RESTRICT,
  DROP CONSTRAINT interactions_about_check,
  ADD CONSTRAINT interactions_about_check CHECK (num_nonnulls(contact_id, lead_id, deal_id) > 0);
CREATE INDEX interactions_deal_idx ON interactions (deal_id, occurred_at DESC) WHERE deal_id IS NOT NULL;

-- A follow-up can be about a lead or deal whose person isn't a contact yet, and can be someone's to do.
ALTER TABLE follow_ups
  ALTER COLUMN contact_id DROP NOT NULL,
  ADD COLUMN lead_id     uuid REFERENCES crm_leads (id) ON DELETE RESTRICT,
  ADD COLUMN deal_id     uuid REFERENCES crm_deals (id) ON DELETE RESTRICT,
  ADD COLUMN owner_email text,
  ADD CONSTRAINT follow_ups_about_check CHECK (num_nonnulls(contact_id, lead_id, deal_id) > 0);
CREATE INDEX follow_ups_lead_idx ON follow_ups (lead_id) WHERE lead_id IS NOT NULL;
CREATE INDEX follow_ups_deal_idx ON follow_ups (deal_id) WHERE deal_id IS NOT NULL;

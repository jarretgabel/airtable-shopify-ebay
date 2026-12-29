-- CRM Stage 4 (tracker #102): what the AI thinks each piece of gear in a quote request would sell for, and what the team
-- thinks of the total. A guide to what to look at first: nothing here is an offer, reaches the seller or changes a lead.
CREATE TABLE crm_item_values (
  base_id      text        NOT NULL,
  table_id     text        NOT NULL,
  record_id    text        NOT NULL,
  -- Fingerprint of the gear text that was sent, so an item is only priced again when that changes.
  input_hash   text        NOT NULL,
  model        text        NOT NULL,
  -- US dollars. Null when there was no usable answer.
  low          integer,
  likely       integer     CHECK (likely > 0),
  high         integer,
  confidence   text        CHECK (confidence IN ('high', 'medium', 'low')),
  explanation  text,
  failures     integer     NOT NULL DEFAULT 0,
  checked_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (base_id, table_id, record_id)
);

-- One answer per request, kept on one of its items so that changing a Pick Up ID keeps it.
CREATE TABLE crm_lead_value_feedback (
  base_id          text        NOT NULL,
  table_id         text        NOT NULL,
  record_id        text        NOT NULL,
  rating           text        NOT NULL CHECK (rating IN ('up', 'down')),
  corrected_value  integer     CHECK (corrected_value > 0),
  -- The estimate they were looking at, because it can change later.
  shown_likely     integer,
  given_by         text        NOT NULL,
  given_at         timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (base_id, table_id, record_id)
);

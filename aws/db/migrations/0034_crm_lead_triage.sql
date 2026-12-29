-- CRM Stage 4 (tracker #101): what the AI check makes of each new quote request, and whether Ed agrees.
-- Advice only: nothing here changes a lead's status. It hangs on the request's first item, not on crm_leads, so checking a
-- request doesn't create a lead, and changing a Pick Up ID keeps the answer.
CREATE TABLE crm_lead_triage (
  base_id        text        NOT NULL,
  table_id       text        NOT NULL,
  record_id      text        NOT NULL,
  -- Fingerprint of the text that was sent, so a request is only checked again when its gear changes.
  input_hash     text        NOT NULL,
  model          text        NOT NULL,
  -- 0 to 100: how likely the team is to want it. Null when the check gave no usable answer.
  keep_score     integer     CHECK (keep_score BETWEEN 0 AND 100),
  reason         text,
  explanation    text,
  failures       integer     NOT NULL DEFAULT 0,
  checked_at     timestamptz NOT NULL DEFAULT now(),
  feedback       text        CHECK (feedback IN ('agree', 'not-junk')),
  feedback_by    text,
  feedback_at    timestamptz,
  PRIMARY KEY (base_id, table_id, record_id)
);

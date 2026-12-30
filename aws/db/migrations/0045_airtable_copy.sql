-- Exact copies of four Airtable tables, kept so Airtable can be retired (tracker #110). No app screen reads this table.
-- Separate from records, which allows a SKU only once; SB Inventory repeats a few.
CREATE TABLE IF NOT EXISTS airtable_copy (
  base_id             text NOT NULL,
  table_id            text NOT NULL,
  table_name          text NOT NULL,
  record_id           text NOT NULL,
  fields              jsonb NOT NULL,
  airtable_created_at timestamptz,
  copied_at           timestamptz NOT NULL DEFAULT now(),
  -- Set when a later copy no longer finds the record in Airtable. The copy itself is kept.
  gone_at             timestamptz,
  PRIMARY KEY (base_id, table_id, record_id)
);

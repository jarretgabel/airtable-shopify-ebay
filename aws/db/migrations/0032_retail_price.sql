-- Retail Price: what the item sells for new, in dollars. Internal only: no Shopify or eBay mapper reads it.
-- The store only writes fields listed in source_fields, so register it for the workflow table (the one with
-- Workflow Status), and give it a reporting column in items. The code that reads and writes items.retail_price
-- needs this migration first.
INSERT INTO source_fields (base_id, table_id, field_id, name, type, options, synced_at)
SELECT DISTINCT base_id, table_id, 'pgRetailPrice', 'Retail Price', 'currency', '{"precision": 2, "symbol": "$"}'::jsonb, now()
FROM source_fields
WHERE name = 'Workflow Status'
  AND NOT EXISTS (
    SELECT 1 FROM source_fields existing
    WHERE existing.base_id = source_fields.base_id
      AND existing.table_id = source_fields.table_id
      AND existing.name = 'Retail Price'
  )
ON CONFLICT (base_id, table_id, field_id) DO NOTHING;

ALTER TABLE items ADD COLUMN retail_price numeric;

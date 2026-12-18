-- Storage Location (#34): free text for where an item physically sits ("Palette 3", "Bin 6").
-- Postgres only: there is no Airtable field. The Postgres-first store only writes fields listed in
-- airtable_fields, so register it there for the listings/workflow table (the one with Workflow Status).
-- Internal only: the Shopify and eBay mappers never read it.
-- A re-run of the Airtable backfill replaces records.fields and would clear stored values.
INSERT INTO airtable_fields (base_id, table_id, field_id, name, type, options, synced_at)
SELECT DISTINCT base_id, table_id, 'pgStorageLocation', 'Storage Location', 'singleLineText', '{}'::jsonb, now()
FROM airtable_fields
WHERE name = 'Workflow Status'
  AND NOT EXISTS (
    SELECT 1 FROM airtable_fields existing
    WHERE existing.base_id = airtable_fields.base_id
      AND existing.table_id = airtable_fields.table_id
      AND existing.name = 'Storage Location'
  )
ON CONFLICT (base_id, table_id, field_id) DO NOTHING;

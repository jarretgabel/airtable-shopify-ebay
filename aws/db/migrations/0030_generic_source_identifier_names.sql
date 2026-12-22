-- Issue #48 phase 4: rename the remaining Airtable-era column/table names to generic ones now
-- that Postgres is the only data store. Plain renames only -- data, types and all other
-- constraints are unchanged, only names. The application code that queries these columns and
-- table by literal name must deploy together with this migration, not before it.

ALTER TABLE records RENAME COLUMN airtable_record_id TO source_record_id;
ALTER TABLE records RENAME COLUMN airtable_created_at TO source_created_at;
ALTER INDEX records_airtable_record_id_idx RENAME TO records_source_record_id_idx;

ALTER TABLE records_archive RENAME COLUMN airtable_record_id TO source_record_id;
ALTER TABLE records_archive RENAME COLUMN airtable_created_at TO source_created_at;

ALTER TABLE items RENAME COLUMN airtable_record_id TO source_record_id;
ALTER TABLE items RENAME COLUMN airtable_created_at TO source_created_at;
ALTER INDEX items_airtable_record_id_key RENAME TO items_source_record_id_key;

ALTER TABLE airtable_fields RENAME TO source_fields;
ALTER INDEX airtable_fields_name_idx RENAME TO source_fields_name_idx;
ALTER INDEX airtable_fields_pkey RENAME TO source_fields_pkey;

-- Retire the legacy "Approved for Publish" Workflow Status (#41). It meant the same as
-- "Awaiting Pre-Listing Review" and used to share its "Ready to List" label.
-- Moves every item still on it, logs each move in workflow_status_events, and removes the choice
-- from the Workflow Status options so it can no longer be picked. Postgres only; Airtable is not touched.

INSERT INTO workflow_status_events (base_id, table_id, record_id, from_status, to_status, changed_at, changed_by)
SELECT base_id, table_id, record_id, 'Approved for Publish', 'Awaiting Pre-Listing Review', now(), 'Migration 0028 (#41)'
FROM records
WHERE fields ->> 'Workflow Status' = 'Approved for Publish' AND deleted_at IS NULL;

UPDATE records
SET fields = jsonb_set(fields, '{Workflow Status}', '"Awaiting Pre-Listing Review"'), synced_at = now()
WHERE fields ->> 'Workflow Status' = 'Approved for Publish';

UPDATE records_archive
SET fields = jsonb_set(fields, '{Workflow Status}', '"Awaiting Pre-Listing Review"')
WHERE fields ->> 'Workflow Status' = 'Approved for Publish';

UPDATE airtable_fields
SET options = jsonb_set(
      options,
      '{choices}',
      (SELECT coalesce(jsonb_agg(choice ORDER BY position), '[]'::jsonb)
       FROM jsonb_array_elements(options -> 'choices') WITH ORDINALITY AS c(choice, position)
       WHERE choice ->> 'name' <> 'Approved for Publish')
    ),
    synced_at = now()
WHERE name = 'Workflow Status'
  AND options -> 'choices' @> '[{"name": "Approved for Publish"}]';

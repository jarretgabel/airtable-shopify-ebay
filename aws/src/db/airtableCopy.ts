import type { ClientBase } from 'pg';

export interface AirtableTable { id: string; name: string }
export interface AirtableRow { id: string; createdTime: string; fields: Record<string, unknown> }
export interface CopyPlan {
  table: AirtableTable;
  added: AirtableRow[];
  changed: AirtableRow[];
  same: number;
  /** Records the app already has. They aren't copied, and an earlier copy is removed. */
  inApp: number;
  repeatIds: string[];
  goneIds: string[];
}

/** Links to attachments expire after about two hours, so only what identifies the file is kept. */
function withoutAttachmentLinks(value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  return value.map((entry: unknown) => {
    if (!entry || typeof entry !== 'object' || !('url' in entry) || !('id' in entry) || !String(entry.id).startsWith('att')) return entry;
    return Object.fromEntries(Object.entries(entry).filter(([key]) => key !== 'url' && key !== 'thumbnails'));
  });
}

/** Airtable's clock, not data. It changes on every read, so keeping it would make every record look edited. */
const CLOCK_FIELD = 'Current Time';

export function toCopiedFields(fields: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(fields).filter(([name]) => name !== CLOCK_FIELD).map(([name, value]) => [name, withoutAttachmentLinks(value)]));
}

/** The same text for the same value, whatever order the keys come back in. */
export function stableJson(value: unknown): string {
  return JSON.stringify(value, (_key, inner: unknown) => (
    inner && typeof inner === 'object' && !Array.isArray(inner)
      ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => (a < b ? -1 : 1)))
      : inner
  ));
}

/** Compares what Airtable has now with what was copied before, leaving out what the app already has. Reads only. */
export async function planTableCopy(
  client: ClientBase, baseId: string, table: AirtableTable, rows: AirtableRow[], isInApp: (row: AirtableRow) => boolean = () => false,
): Promise<CopyPlan> {
  const stored = (await client.query('SELECT record_id, fields, gone_at FROM airtable_copy WHERE base_id = $1 AND table_id = $2', [baseId, table.id])).rows;
  // An empty answer for a table that had records is far more likely a failed read than a real deletion.
  if (rows.length === 0 && stored.length > 0) throw new Error(`${table.name} came back empty but ${stored.length} records were copied before.`);

  const before = new Map(stored.map((row) => [row.record_id as string, row]));
  const plan: CopyPlan = { table, added: [], changed: [], same: 0, inApp: 0, repeatIds: [], goneIds: [] };
  for (const row of rows) {
    const copied = { ...row, fields: toCopiedFields(row.fields) };
    const earlier = before.get(row.id);
    before.delete(row.id);
    if (isInApp(row)) {
      plan.inApp += 1;
      if (earlier) plan.repeatIds.push(row.id);
    } else if (!earlier) plan.added.push(copied);
    else if (earlier.gone_at !== null || stableJson(earlier.fields) !== stableJson(copied.fields)) plan.changed.push(copied);
    else plan.same += 1;
  }
  plan.goneIds = [...before.values()].filter((row) => row.gone_at === null).map((row) => row.record_id as string);
  return plan;
}

const BATCH = 200;

/** Run inside a transaction. Only repeats of what the app has are removed; a record that left Airtable keeps its copy and gets gone_at. */
export async function saveTableCopy(client: ClientBase, baseId: string, plan: CopyPlan): Promise<void> {
  const rows = [...plan.added, ...plan.changed];
  for (let start = 0; start < rows.length; start += BATCH) {
    const batch = rows.slice(start, start + BATCH).map((row) => ({ record_id: row.id, created: row.createdTime, fields: row.fields }));
    await client.query(
      `INSERT INTO airtable_copy (base_id, table_id, table_name, record_id, fields, airtable_created_at)
       SELECT $1, $2, $3, x.record_id, x.fields, x.created FROM jsonb_to_recordset($4::jsonb) AS x (record_id text, created timestamptz, fields jsonb)
       ON CONFLICT (base_id, table_id, record_id) DO UPDATE
         SET table_name = excluded.table_name, fields = excluded.fields, copied_at = now(), gone_at = NULL`,
      [baseId, plan.table.id, plan.table.name, JSON.stringify(batch)],
    );
  }
  if (plan.repeatIds.length > 0) {
    await client.query('DELETE FROM airtable_copy WHERE base_id = $1 AND table_id = $2 AND record_id = ANY ($3)', [baseId, plan.table.id, plan.repeatIds]);
  }
  if (plan.goneIds.length > 0) {
    await client.query('UPDATE airtable_copy SET gone_at = now() WHERE base_id = $1 AND table_id = $2 AND record_id = ANY ($3)', [baseId, plan.table.id, plan.goneIds]);
  }
}

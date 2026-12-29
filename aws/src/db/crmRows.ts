import type { Queryable } from './sellersSummary.js';

/** Tables whose rows are saved whole from one form. Names come from here, never from a request. */
const TABLES = {
  reply: 'crm_saved_replies', want: 'crm_wants', 'review-request': 'crm_review_requests', vendor: 'crm_vendors',
  'marketing-content': 'marketing_content', 'marketing-fact': 'marketing_facts',
} as const;
export type RowEntity = keyof typeof TABLES;
/** Column names and values. The keys are written into the SQL, so they must be fixed in code. */
export type RowValues = Record<string, string | number | boolean | string[] | null>;

async function audit(db: Queryable, entity: RowEntity, id: string, op: 'create' | 'update', fields: Record<string, unknown>, by: string): Promise<void> {
  await db.query(`INSERT INTO crm_audit_log (entity, entity_id, op, fields, by_email) VALUES ($1, $2, $3, $4::jsonb, $5)`, [entity, id, op, JSON.stringify(fields), by]);
}

/** Adds a row, with its history. Run it in a transaction. */
export async function insertRow(db: Queryable, entity: RowEntity, values: RowValues, by: string): Promise<string> {
  const columns = Object.keys(values);
  const result = await db.query(
    `INSERT INTO ${TABLES[entity]} (${columns.join(', ')}, created_by, updated_by)
     VALUES (${columns.map((_, index) => `$${index + 2}`).join(', ')}, $1, $1) RETURNING id`,
    [by, ...Object.values(values)],
  );
  const id = String(result.rows[0].id);
  await audit(db, entity, id, 'create', values, by);
  return id;
}

/** Saves what changed, with its history. False when there is no such row. Run it in a transaction. */
export async function updateRow(db: Queryable, entity: RowEntity, id: string, values: RowValues, by: string): Promise<boolean> {
  // As JSON, so a date reads back as the same text it was saved from.
  const before = (await db.query(`SELECT to_jsonb(t) AS row FROM ${TABLES[entity]} t WHERE id = $1 FOR UPDATE`, [id])).rows[0]?.row as Record<string, unknown> | undefined;
  if (!before) return false;
  const changed = Object.entries(values).filter(([column, value]) => JSON.stringify(before[column] ?? null) !== JSON.stringify(value));
  if (changed.length === 0) return true;
  await db.query(
    `UPDATE ${TABLES[entity]} SET ${changed.map(([column], index) => `${column} = $${index + 3}`).join(', ')}, updated_by = $2, updated_at = now() WHERE id = $1`,
    [id, by, ...changed.map(([, value]) => value)],
  );
  await audit(db, entity, id, 'update', Object.fromEntries(changed.map(([column, value]) => [column, { from: before[column] ?? null, to: value }])), by);
  return true;
}

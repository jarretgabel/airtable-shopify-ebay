import type { Queryable } from './sellersSummary.js';

export const OPTION_KINDS = ['lead-reason', 'deal-lost-reason', 'deal-unqualified-reason', 'source', 'deal-stage'] as const;
export type OptionKind = (typeof OPTION_KINDS)[number];

export interface CrmOption { id: string; kind: OptionKind; value: string; position: number; followUpDays: number | null }
export interface OptionInput { value: string; followUpDays: number | null }

export async function listOptions(db: Queryable): Promise<CrmOption[]> {
  const result = await db.query(`SELECT id, kind, value, position, follow_up_days FROM crm_options WHERE archived_at IS NULL ORDER BY kind, position, value`);
  return result.rows.map((row) => ({
    id: String(row.id), kind: row.kind as OptionKind, value: String(row.value), position: Number(row.position),
    followUpDays: row.follow_up_days == null ? null : Number(row.follow_up_days),
  }));
}

/** Replaces one list, in the order given. Entries left out are archived. Run it in a transaction. */
export async function saveOptions(db: Queryable, kind: OptionKind, entries: OptionInput[], by: string): Promise<void> {
  await db.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`crm-options:${kind}`]);
  const values = entries.map((entry) => entry.value);
  await db.query(
    `UPDATE crm_options SET archived_at = now(), updated_at = now(), updated_by = $3 WHERE kind = $1 AND archived_at IS NULL AND value <> ALL($2::text[])`,
    [kind, values, by],
  );
  await db.query(
    `INSERT INTO crm_options (kind, value, position, follow_up_days, updated_by)
     SELECT $1, v, n - 1, d, $4 FROM unnest($2::text[], $3::int[]) WITH ORDINALITY AS x (v, d, n)
     ON CONFLICT (kind, value) DO UPDATE SET position = EXCLUDED.position, follow_up_days = EXCLUDED.follow_up_days,
       updated_by = EXCLUDED.updated_by, updated_at = now(), archived_at = NULL`,
    [kind, values, entries.map((entry) => entry.followUpDays), by],
  );
  await db.query(
    `INSERT INTO crm_audit_log (entity, entity_id, op, fields, by_email) VALUES ('options', $1, 'update', $2::jsonb, $3)`,
    [kind, JSON.stringify({ entries }), by],
  );
}

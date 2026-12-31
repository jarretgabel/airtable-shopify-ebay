import type { TriageItem, TriageLead, TriageVerdict } from '../providers/ai/leadTriage.js';
import type { Queryable } from './sellersSummary.js';
import { QUOTE_SOURCES_SQL } from './quoteSources.js';

/**
 * Below this score a lead is listed as likely junk. Chosen on older leads, then measured once on newer ones (tracker #101):
 * it flagged 45% of the requests the team rejected, 11 of the 87 it had kept, and 1 of 215 that got an offer.
 */
export const LIKELY_JUNK_BELOW = 30;
/** After this many unusable answers a request is left alone until its gear changes. */
export const MAX_FAILURES = 3;

export const TRIAGE_FEEDBACK = ['agree', 'not-junk'] as const;
export type TriageFeedback = (typeof TRIAGE_FEEDBACK)[number];

export interface RecordRef { baseId: string; tableId: string; recordId: string }
export interface TriageCandidate { ref: RecordRef; lead: TriageLead; checkedHash: string | null; failures: number }
export interface LeadTriage { submissionKey: string; likelyJunk: boolean; reason: string | null; explanation: string | null; checkedAt: string; feedback: TriageFeedback | null }

/** What the Leads page groups by: the Pick Up ID, or the record id without one. */
export const LEAD_KEY = `coalesce(nullif(btrim(r.fields->>'Pick Up ID'), ''), r.record_id)`;

/** Field values can be text, yes/no or a list, depending on how the form sent them. */
export function fieldText(value: unknown): string | null {
  if (Array.isArray(value)) return value.map(fieldText).filter(Boolean).join(', ') || null;
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return typeof value === 'string' || typeof value === 'number' ? String(value).trim() || null : null;
}

const toItem = (fields: Record<string, unknown>): TriageItem => ({
  make: fieldText(fields.Make), model: fieldText(fields.Model), condition: fieldText(fields['Customer Cosmetic Notes']),
  issues: fieldText(fields['Customer Functional Notes']), included: fieldText(fields['Customer Inclusion Notes']),
  originalBox: fieldText(fields['Original Box']), originalOwner: fieldText(fields['Original Owner']), smoke: fieldText(fields['Smoke Exposure']),
});

/** Quote form requests still waiting for a decision, newest first. One nobody has touched, or only marked "new". */
export async function listTriageCandidates(db: Queryable): Promise<TriageCandidate[]> {
  const { rows } = await db.query(
    `SELECT ${LEAD_KEY} AS key, r.base_id, r.table_id, r.record_id, r.source_created_at,
       (SELECT jsonb_object_agg(f.key, f.value) FROM jsonb_each(r.fields) f WHERE f.key = ANY ($1)) AS fields,
       t.record_id AS anchor, t.input_hash, t.failures
     FROM records r
     LEFT JOIN crm_lead_triage t ON t.base_id = r.base_id AND t.table_id = r.table_id AND t.record_id = r.record_id
     LEFT JOIN crm_lead_items li ON li.base_id = r.base_id AND li.table_id = r.table_id AND li.record_id = r.record_id
     LEFT JOIN crm_leads l ON l.id = li.lead_id
     WHERE r.deleted_at IS NULL AND r.fields->>'Workflow Status' = 'Pending Review' AND r.fields->>'Workflow Source' IN (${QUOTE_SOURCES_SQL})
       AND (l.id IS NULL OR l.status = 'new')
     ORDER BY r.source_created_at NULLS LAST, r.record_id`,
    [[
      'Make', 'Model', 'Customer Cosmetic Notes', 'Customer Functional Notes', 'Customer Inclusion Notes', 'Original Box', 'Original Owner',
      'Smoke Exposure', 'Seller Location', 'Acquired From', 'Seller Email', 'Seller Phone', 'Seller Zip Code',
    ]],
  );
  const groups = new Map<string, typeof rows>();
  for (const row of rows) groups.set(String(row.key), [...(groups.get(String(row.key)) ?? []), row]);
  return [...groups.values()].map((group): TriageCandidate => {
    const anchor = group.find((row) => row.anchor) ?? group[0];
    const fields = group.map((row) => (row.fields ?? {}) as Record<string, unknown>);
    const all = (name: string) => [...new Set(fields.map((item) => fieldText(item[name])))];
    return {
      ref: { baseId: String(anchor.base_id), tableId: String(anchor.table_id), recordId: String(anchor.record_id) },
      lead: {
        region: all('Seller Location').find(Boolean) ?? null, items: fields.map(toItem),
        sellerDetails: ['Acquired From', 'Seller Email', 'Seller Phone', 'Seller Zip Code'].flatMap(all),
      },
      checkedHash: anchor.anchor ? String(anchor.input_hash) : null,
      failures: Number(anchor.failures ?? 0),
    };
  }).reverse();
}

/** Keeps any feedback already given. */
export async function saveVerdict(db: Queryable, ref: RecordRef, inputHash: string, model: string, verdict: TriageVerdict): Promise<void> {
  await db.query(
    `INSERT INTO crm_lead_triage (base_id, table_id, record_id, input_hash, model, keep_score, reason, explanation)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (base_id, table_id, record_id) DO UPDATE SET input_hash = EXCLUDED.input_hash, model = EXCLUDED.model,
       keep_score = EXCLUDED.keep_score, reason = EXCLUDED.reason, explanation = EXCLUDED.explanation, failures = 0, checked_at = now()`,
    [ref.baseId, ref.tableId, ref.recordId, inputHash, model, verdict.keepScore, verdict.reason, verdict.explanation],
  );
}

/** An unusable answer leaves the lead unflagged. */
export async function saveFailure(db: Queryable, ref: RecordRef, inputHash: string, model: string): Promise<void> {
  await db.query(
    `INSERT INTO crm_lead_triage AS t (base_id, table_id, record_id, input_hash, model, failures) VALUES ($1, $2, $3, $4, $5, 1)
     ON CONFLICT (base_id, table_id, record_id) DO UPDATE SET keep_score = NULL, reason = NULL, explanation = NULL, model = EXCLUDED.model,
       failures = CASE WHEN t.input_hash = EXCLUDED.input_hash THEN t.failures + 1 ELSE 1 END, input_hash = EXCLUDED.input_hash, checked_at = now()`,
    [ref.baseId, ref.tableId, ref.recordId, inputHash, model],
  );
}

const SELECT_TRIAGE = `
  SELECT DISTINCT ON (key) ${LEAD_KEY} AS key, t.keep_score, t.reason, t.explanation, t.checked_at, t.feedback
  FROM crm_lead_triage t
  JOIN records r ON r.base_id = t.base_id AND r.table_id = t.table_id AND r.record_id = t.record_id AND r.deleted_at IS NULL
  WHERE t.keep_score IS NOT NULL`;

function mapTriage(row: Record<string, unknown>): LeadTriage {
  return {
    submissionKey: String(row.key), likelyJunk: Number(row.keep_score) < LIKELY_JUNK_BELOW, reason: row.reason == null ? null : String(row.reason),
    explanation: row.explanation == null ? null : String(row.explanation),
    checkedAt: new Date(row.checked_at as string | Date).toISOString(), feedback: (row.feedback as TriageFeedback | null) ?? null,
  };
}

export async function listLeadTriage(db: Queryable): Promise<LeadTriage[]> {
  return (await db.query(`${SELECT_TRIAGE} ORDER BY key, t.checked_at DESC`)).rows.map(mapTriage);
}

/** Records what Ed thinks of the check; null takes it back. Null when the lead was never checked. Never touches the lead. */
export async function saveTriageFeedback(db: Queryable, key: string, feedback: TriageFeedback | null, by: string): Promise<LeadTriage | null> {
  await db.query(
    `UPDATE crm_lead_triage t SET feedback = $2::text, feedback_by = CASE WHEN $2::text IS NULL THEN NULL ELSE $3 END,
       feedback_at = CASE WHEN $2::text IS NULL THEN NULL ELSE now() END
     FROM records r
     WHERE r.base_id = t.base_id AND r.table_id = t.table_id AND r.record_id = t.record_id AND r.deleted_at IS NULL AND ${LEAD_KEY} = $1`,
    [key, feedback, by],
  );
  const row = (await db.query(`${SELECT_TRIAGE} AND ${LEAD_KEY} = $1 ORDER BY key, t.checked_at DESC`, [key])).rows[0];
  return row ? mapTriage(row) : null;
}

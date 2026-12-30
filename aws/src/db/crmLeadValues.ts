import type { ItemValue, ValueItem } from '../providers/ai/leadValue.js';
import type { PastSale } from '../providers/ai/pastSales.js';
import { fieldText, LEAD_KEY, type RecordRef } from './crmLeadTriage.js';
import type { Queryable } from './sellersSummary.js';
import { QUOTE_SOURCES_SQL } from './quoteSources.js';

/** Resale value of the whole request, in dollars. Starting cut-offs, for Ed to confirm (tracker #102). */
export const HIGH_VALUE_FROM = 1000;
export const LOW_VALUE_BELOW = 300;

export const VALUE_RATINGS = ['up', 'down'] as const;
export type ValueRating = (typeof VALUE_RATINGS)[number];
export type ValueLevel = 'high' | 'medium' | 'low';

export interface ValueCandidate { ref: RecordRef; item: ValueItem; checkedHash: string | null; failures: number }
export interface LeadValueItem { title: string; low: number | null; high: number | null; explanation: string | null }
export interface LeadValue {
  submissionKey: string;
  /** Totals for the items we could price; null when there were none. */
  low: number | null;
  likely: number | null;
  high: number | null;
  /** From the team's own figure when they gave one. Null when we can't tell. */
  level: ValueLevel | null;
  /** Items left out of the total because the check wasn't sure, or hasn't run yet. */
  unpriced: number;
  items: LeadValueItem[];
  feedback: { rating: ValueRating; value: number | null } | null;
}

const OPEN_REQUEST = `r.deleted_at IS NULL AND r.fields->>'Workflow Status' = 'Pending Review' AND r.fields->>'Workflow Source' IN (${QUOTE_SOURCES_SQL})`;
const SAME_RECORD = (a: string, b: string) => `${a}.base_id = ${b}.base_id AND ${a}.table_id = ${b}.table_id AND ${a}.record_id = ${b}.record_id`;
const refOf = (row: Record<string, unknown>): RecordRef => ({ baseId: String(row.base_id), tableId: String(row.table_id), recordId: String(row.record_id) });
const numberOrNull = (value: unknown) => (value == null ? null : Number(value));

/** Every item in an open quote request, newest first. */
export async function listValueCandidates(db: Queryable): Promise<ValueCandidate[]> {
  const { rows } = await db.query(
    `SELECT r.base_id, r.table_id, r.record_id, v.input_hash, v.failures, r.fields->'Make' AS make, r.fields->'Model' AS model,
       r.fields->'Customer Cosmetic Notes' AS condition, r.fields->'Customer Functional Notes' AS issues,
       ARRAY[r.fields->>'Acquired From', r.fields->>'Seller Email', r.fields->>'Seller Phone', r.fields->>'Seller Zip Code'] AS seller
     FROM records r
     LEFT JOIN crm_item_values v ON ${SAME_RECORD('v', 'r')}
     LEFT JOIN crm_lead_items li ON ${SAME_RECORD('li', 'r')}
     LEFT JOIN crm_leads l ON l.id = li.lead_id
     WHERE ${OPEN_REQUEST} AND (l.id IS NULL OR l.status NOT IN ('unqualified', 'converted'))
     ORDER BY r.source_created_at DESC NULLS FIRST, r.record_id`,
  );
  return rows.map((row) => ({
    ref: refOf(row),
    item: {
      make: fieldText(row.make), model: fieldText(row.model), condition: fieldText(row.condition), issues: fieldText(row.issues),
      sellerDetails: row.seller as Array<string | null>,
    },
    checkedHash: row.input_hash == null ? null : String(row.input_hash),
    failures: Number(row.failures ?? 0),
  }));
}

/** What we sold and for how much, newest first. Under $20 is a token price or part of a lot. */
export async function listPastSales(db: Queryable): Promise<PastSale[]> {
  const { rows } = await db.query(
    `SELECT r.fields->'Make' AS make, r.fields->'Model' AS model, r.fields->'Component Type' AS type, r.fields->>'Sale Price' AS price
     FROM records r
     WHERE r.deleted_at IS NULL AND r.fields->>'Sale Price' ~ '^[0-9]+(\\.[0-9]+)?$' AND (r.fields->>'Sale Price')::numeric >= 20
     ORDER BY coalesce(nullif(r.fields->>'Arrival Date', ''), to_char(r.source_created_at, 'YYYY-MM-DD')) DESC NULLS LAST, r.record_id`,
  );
  return rows.flatMap((row): PastSale[] => {
    const make = fieldText(row.make);
    const model = fieldText(row.model);
    return make && model ? [{ make, model, type: fieldText(jsonList(row.type)), price: Number(row.price) }] : [];
  });
}

/** Lists copied from Airtable are stored as JSON text. */
function jsonList(value: unknown): unknown {
  if (typeof value !== 'string' || !value.startsWith('[')) return value;
  try { return JSON.parse(value); } catch { return value; }
}

export async function saveItemValue(db: Queryable, ref: RecordRef, inputHash: string, model: string, value: ItemValue): Promise<void> {
  await db.query(
    `INSERT INTO crm_item_values (base_id, table_id, record_id, input_hash, model, low, likely, high, confidence, explanation)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     ON CONFLICT (base_id, table_id, record_id) DO UPDATE SET input_hash = EXCLUDED.input_hash, model = EXCLUDED.model, low = EXCLUDED.low,
       likely = EXCLUDED.likely, high = EXCLUDED.high, confidence = EXCLUDED.confidence, explanation = EXCLUDED.explanation, failures = 0, checked_at = now()`,
    [ref.baseId, ref.tableId, ref.recordId, inputHash, model, value.low, value.likely, value.high, value.confidence, value.explanation],
  );
}

export async function saveValueFailure(db: Queryable, ref: RecordRef, inputHash: string, model: string): Promise<void> {
  await db.query(
    `INSERT INTO crm_item_values AS v (base_id, table_id, record_id, input_hash, model, failures) VALUES ($1, $2, $3, $4, $5, 1)
     ON CONFLICT (base_id, table_id, record_id) DO UPDATE SET low = NULL, likely = NULL, high = NULL, confidence = NULL, explanation = NULL,
       model = EXCLUDED.model, failures = CASE WHEN v.input_hash = EXCLUDED.input_hash THEN v.failures + 1 ELSE 1 END,
       input_hash = EXCLUDED.input_hash, checked_at = now()`,
    [ref.baseId, ref.tableId, ref.recordId, inputHash, model],
  );
}

/** A low total with something left out could still be worth a look, so it gets no color. */
export function valueLevel(amount: number | null, unpriced: number): ValueLevel | null {
  if (amount === null) return null;
  if (amount >= HIGH_VALUE_FROM) return 'high';
  if (amount >= LOW_VALUE_BELOW) return 'medium';
  return unpriced > 0 ? null : 'low';
}

function toLeadValue(key: string, rows: Array<Record<string, unknown>>): LeadValue {
  // When the check wasn't sure, its prices are kept in the table but not shown.
  const isPriced = (row: Record<string, unknown>) => row.likely != null && row.confidence !== 'low';
  const priced = rows.filter(isPriced);
  const total = (field: string) => (priced.length ? priced.reduce((sum, row) => sum + Number(row[field]), 0) : null);
  const unpriced = rows.length - priced.length;
  const answer = rows.filter((row) => row.rating).sort((a, b) => Number(b.given_at) - Number(a.given_at))[0];
  const corrected = numberOrNull(answer?.corrected_value);
  return {
    submissionKey: key, low: total('low'), likely: total('likely'), high: total('high'), unpriced,
    level: corrected === null ? valueLevel(total('likely'), unpriced) : valueLevel(corrected, 0),
    items: rows.map((row) => ({
      title: [fieldText(row.make), fieldText(row.model)].filter(Boolean).join(' ') || 'Unnamed item',
      low: isPriced(row) ? Number(row.low) : null, high: isPriced(row) ? Number(row.high) : null,
      explanation: row.explanation == null ? null : String(row.explanation),
    })),
    feedback: answer ? { rating: answer.rating as ValueRating, value: corrected } : null,
  };
}

/** One row per open request with at least one item checked. */
export async function listLeadValues(db: Queryable, key: string | null = null): Promise<LeadValue[]> {
  const { rows } = await db.query(
    `SELECT ${LEAD_KEY} AS key, r.fields->'Make' AS make, r.fields->'Model' AS model, v.record_id AS checked, v.low, v.likely, v.high, v.confidence, v.explanation,
       f.rating, f.corrected_value, f.given_at
     FROM records r
     LEFT JOIN crm_item_values v ON ${SAME_RECORD('v', 'r')}
     LEFT JOIN crm_lead_value_feedback f ON ${SAME_RECORD('f', 'r')}
     WHERE ${OPEN_REQUEST} AND ($1::text IS NULL OR ${LEAD_KEY} = $1)
     ORDER BY r.source_created_at NULLS LAST, r.record_id`,
    [key],
  );
  const groups = new Map<string, Array<Record<string, unknown>>>();
  for (const row of rows) groups.set(String(row.key), [...(groups.get(String(row.key)) ?? []), row]);
  return [...groups].filter(([, group]) => group.some((row) => row.checked)).map(([id, group]) => toLeadValue(id, group));
}

/** Records what the team thinks of the estimate; null takes it back. Null when the lead has no estimate. Never touches the lead. */
export async function saveValueFeedback(db: Queryable, key: string, feedback: { rating: ValueRating; value: number | null } | null, by: string): Promise<LeadValue | null> {
  const [current] = await listLeadValues(db, key);
  if (!current) return null;
  if (feedback) {
    await db.query(
      `INSERT INTO crm_lead_value_feedback (base_id, table_id, record_id, rating, corrected_value, shown_likely, given_by)
       SELECT r.base_id, r.table_id, r.record_id, $2, $3, $4, $5
       FROM records r LEFT JOIN crm_lead_value_feedback f ON ${SAME_RECORD('f', 'r')}
       WHERE ${OPEN_REQUEST} AND ${LEAD_KEY} = $1
       ORDER BY f.given_at DESC NULLS LAST, r.source_created_at NULLS LAST, r.record_id LIMIT 1
       ON CONFLICT (base_id, table_id, record_id) DO UPDATE SET rating = EXCLUDED.rating, corrected_value = EXCLUDED.corrected_value,
         shown_likely = EXCLUDED.shown_likely, given_by = EXCLUDED.given_by, given_at = now()`,
      [key, feedback.rating, feedback.value, current.likely, by],
    );
  } else {
    await db.query(`DELETE FROM crm_lead_value_feedback f USING records r WHERE ${SAME_RECORD('f', 'r')} AND ${LEAD_KEY} = $1`, [key]);
  }
  return (await listLeadValues(db, key))[0] ?? null;
}

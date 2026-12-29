import { insertRow, updateRow, type RowValues } from './crmRows.js';
import type { Queryable } from './sellersSummary.js';

export const WANT_STATUSES = ['open', 'told', 'closed'] as const;
export type WantStatus = (typeof WANT_STATUSES)[number];

export interface WantInput {
  contactId: string | null;
  /** Only for someone who isn't a saved contact. */
  personName: string | null;
  email: string | null;
  phone: string | null;
  brand: string;
  model: string | null;
  category: string | null;
  maxPriceCents: number | null;
  notes: string | null;
}

export interface CrmWant {
  id: string;
  contactId: string | null;
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  brand: string;
  model: string | null;
  category: string | null;
  maxPriceCents: number | null;
  notes: string | null;
  status: WantStatus;
  createdAt: string;
  updatedAt: string;
}

const text = (value: unknown): string | null => (value == null ? null : String(value));

export async function listWants(db: Queryable, id: string | null = null): Promise<CrmWant[]> {
  const result = await db.query(
    `SELECT w.*, coalesce(nullif(btrim(c.name), ''), w.person_name) AS contact_name, coalesce(w.email, c.email) AS contact_email,
            coalesce(w.phone, nullif(btrim(c.best_phone), '')) AS contact_phone
     FROM crm_wants w LEFT JOIN contacts c ON c.id = w.contact_id
     WHERE $1::uuid IS NULL OR w.id = $1 ORDER BY w.created_at, w.id`,
    [id],
  );
  return result.rows.map((row) => ({
    id: String(row.id), contactId: text(row.contact_id), contactName: text(row.contact_name), contactEmail: text(row.contact_email), contactPhone: text(row.contact_phone),
    brand: String(row.brand), model: text(row.model), category: text(row.category), maxPriceCents: row.max_price_cents == null ? null : Number(row.max_price_cents),
    notes: text(row.notes), status: row.status as WantStatus, createdAt: new Date(row.created_at as string).toISOString(), updatedAt: new Date(row.updated_at as string).toISOString(),
  }));
}

const toRow = (input: WantInput): RowValues => ({
  contact_id: input.contactId, person_name: input.personName, email: input.email, phone: input.phone, brand: input.brand, model: input.model, category: input.category,
  max_price_cents: input.maxPriceCents, notes: input.notes,
});

/** Run it in a transaction. */
export function addWant(db: Queryable, input: WantInput, by: string): Promise<string> {
  return insertRow(db, 'want', toRow(input), by);
}

/** False when there is no such want. Run it in a transaction. */
export function updateWant(db: Queryable, id: string, changes: { status?: WantStatus; details?: WantInput }, by: string): Promise<boolean> {
  return updateRow(db, 'want', id, { ...(changes.details ? toRow(changes.details) : {}), ...(changes.status ? { status: changes.status } : {}) }, by);
}

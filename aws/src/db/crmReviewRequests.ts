import { insertRow, updateRow } from './crmRows.js';
import type { Queryable } from './sellersSummary.js';

/** `asked` false takes back a mark made by mistake. */
export interface ReviewRequestInput { email: string; personName: string | null; item: string | null; asked: boolean }
export interface ReviewRequest { email: string; askedAt: string; askedBy: string | null }

/** Everyone who was asked, newest first. */
export async function listReviewRequests(db: Queryable): Promise<ReviewRequest[]> {
  const result = await db.query(`SELECT email, updated_at, updated_by FROM crm_review_requests WHERE asked ORDER BY updated_at DESC, id`);
  return result.rows.map((row) => ({ email: String(row.email), askedAt: new Date(row.updated_at as string).toISOString(), askedBy: row.updated_by == null ? null : String(row.updated_by) }));
}

/** One row per email. Taking back someone who was never marked saves nothing. Run it in a transaction. */
export async function saveReviewRequest(db: Queryable, input: ReviewRequestInput, by: string): Promise<void> {
  await db.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`crm-review:${input.email}`]);
  const existing = (await db.query(`SELECT id FROM crm_review_requests WHERE email = $1`, [input.email])).rows[0];
  const row = { person_name: input.personName, item: input.item, asked: input.asked };
  if (existing) await updateRow(db, 'review-request', String(existing.id), input.asked ? row : { asked: false }, by);
  else if (input.asked) await insertRow(db, 'review-request', { email: input.email, ...row }, by);
}

import { insertRow, updateRow } from './crmRows.js';
import type { Queryable } from './sellersSummary.js';

export const REPLY_CATEGORIES = ['buying', 'selling-to-us', 'shipping', 'general'] as const;
export type ReplyCategory = (typeof REPLY_CATEGORIES)[number];

export interface ReplyInput { title: string; category: ReplyCategory; subject: string; body: string; removed: boolean }
/** A removed reply is still listed, so the app knows to hide the starter it replaces. */
export interface CrmReply extends ReplyInput { id: string; starterKey: string | null }

export async function listReplies(db: Queryable): Promise<CrmReply[]> {
  const result = await db.query(`SELECT id, starter_key, title, category, subject, body, removed FROM crm_saved_replies ORDER BY lower(title), id`);
  return result.rows.map((row) => ({
    id: String(row.id), starterKey: row.starter_key == null ? null : String(row.starter_key), title: String(row.title), category: row.category as ReplyCategory,
    subject: String(row.subject), body: String(row.body), removed: row.removed === true,
  }));
}

/** Adds a reply. With a starter key it saves the team's version of that starter, whether or not there is one yet. Run it in a transaction. */
export async function addReply(db: Queryable, input: ReplyInput, starterKey: string | null, by: string): Promise<string> {
  if (starterKey) {
    await db.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`crm-reply:${starterKey}`]);
    const existing = (await db.query(`SELECT id FROM crm_saved_replies WHERE starter_key = $1`, [starterKey])).rows[0];
    if (existing) {
      await updateRow(db, 'reply', String(existing.id), { ...input }, by);
      return String(existing.id);
    }
  }
  return insertRow(db, 'reply', { ...input, starter_key: starterKey }, by);
}

export function updateReply(db: Queryable, id: string, input: ReplyInput, by: string): Promise<boolean> {
  return updateRow(db, 'reply', id, { ...input }, by);
}

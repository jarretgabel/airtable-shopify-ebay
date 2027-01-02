import { addAudit } from './crmHistory.js';
import { lockContacts } from './normalizeApply.js';
import type { Queryable } from './sellersSummary.js';

/** Deleting a contact made by mistake (#114). Run it in a transaction. */

export type DeleteContactResult = { status: 'deleted' | 'missing' } | { status: 'in-use'; reasons: string[] };

/** What keeps a contact, in the words staff see after "This contact has". `$1` is the contact, `$2` its addresses in lower case. */
const KEEPS: Array<[reason: string, from: string]> = [
  // Items in the trash count too: the seller sync would add the contact again.
  ['items', 'items WHERE seller_contact_id = $1'],
  ['notes or calls', 'interactions WHERE contact_id = $1'],
  ['follow-ups', 'follow_ups WHERE contact_id = $1'],
  ['Inbox questions', 'inquiries WHERE contact_id = $1'],
  ['leads', 'crm_leads WHERE contact_id = $1'],
  ['deals', 'crm_deals WHERE contact_id = $1'],
  ['want list entries', 'crm_wants WHERE contact_id = $1'],
  ['pickups', 'crm_pickups WHERE contact_id = $1'],
  ['trade-ins', 'crm_trade_ins WHERE contact_id = $1'],
  // These five match by address, so no foreign key protects them.
  ['emails', 'crm_email_threads WHERE lower(person_email) = ANY ($2::text[])'],
  ['orders', `records WHERE lower(trim(fields->>'Buyer Email')) = ANY ($2::text[])`],
  ['a review request', 'crm_review_requests WHERE email = ANY ($2::text[])'],
  ['older quote requests', `airtable_copy WHERE table_name = 'Quote Requests' AND lower(trim(fields->>'Email')) = ANY ($2::text[])`],
  ['older quotes or receipts', `airtable_copy WHERE table_name = 'Quotes and Receipts' AND lower(trim(fields->>'Email')) = ANY ($2::text[])`],
  // Without the row, nothing would remember that they said no.
  ['a mailing list opt-out', 'contacts WHERE id = $1 AND mailing_list_left_at IS NOT NULL'],
  // Undone merges count too: the merge log still points here.
  ['a merge with another contact', 'crm_contact_merges WHERE kept_id = $1 OR merged_id = $1'],
];

export async function deleteContact(db: Queryable, id: string, by: string): Promise<DeleteContactResult> {
  // The seller sync takes the same lock, so it can't link an item in between. The row lock holds off everything else.
  await lockContacts(db);
  const row = (await db.query(`SELECT to_jsonb(c) AS row FROM contacts c WHERE id = $1 FOR UPDATE`, [id])).rows[0]?.row as Record<string, unknown> | undefined;
  if (!row) return { status: 'missing' };
  const emails = [row.email, ...(row.alternate_emails as string[])].flatMap((email) => (email ? [String(email).trim().toLowerCase()] : []));
  const found = (await db.query(
    `SELECT ${KEEPS.map(([, from], index) => `EXISTS (SELECT 1 FROM ${from}) AS k${index}`).join(', ')}`, [id, emails],
  )).rows[0];
  const reasons = KEEPS.flatMap(([reason], index) => (found[`k${index}`] === true ? [reason] : []));
  if (reasons.length > 0) return { status: 'in-use', reasons };
  await db.query(`DELETE FROM crm_not_duplicates WHERE $1 IN (key_a, key_b)`, [`c:${id}`]);
  await db.query(`DELETE FROM contacts WHERE id = $1`, [id]);
  await addAudit(db, 'contact', id, 'delete', row, by);
  return { status: 'deleted' };
}

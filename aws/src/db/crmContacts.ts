import { addAudit } from './crmHistory.js';
import { lockContacts } from './normalizeApply.js';
import { KEPT_CONTACT_ID, type Queryable } from './sellersSummary.js';

/** Contact profiles typed by staff (#78). Run every save in a transaction. */

export const CONTACT_TYPES = ['seller', 'buyer', 'vendor'] as const;
export type ContactType = (typeof CONTACT_TYPES)[number];

export interface ContactProfileInput {
  firstName: string | null; lastName: string | null; company: string | null;
  email: string | null; mobilePhone: string | null; officePhone: string | null; types: ContactType[];
}

export type SaveContactResult =
  | { status: 'saved'; id: string }
  /** The question's sender was already a contact, so it was linked to them and their profile was left alone. */
  | { status: 'linked'; id: string }
  | { status: 'email-taken' | 'email-in-use' | 'missing' | 'question-missing' | 'question-linked' };

type Row = Record<string, unknown>;

const profileRow = (input: ContactProfileInput): Row => ({
  name: [input.firstName, input.lastName].filter(Boolean).join(' ') || input.company,
  first_name: input.firstName, last_name: input.lastName, company: input.company,
  email: input.email, mobile_phone: input.mobilePhone, office_phone: input.officePhone, types: input.types,
});

/** A merged contact still holds its email, for the contact it was merged into. */
async function ownerOfEmail(db: Queryable, email: string | null, exceptId: string | null = null): Promise<string | null> {
  if (!email) return null;
  const result = await db.query(
    `SELECT ${KEPT_CONTACT_ID} AS id FROM contacts WHERE id IS DISTINCT FROM $2::uuid AND (lower(email) = $1 OR $1 = ANY (SELECT lower(a) FROM unnest(alternate_emails) AS a))
     ORDER BY (lower(email) = $1) DESC NULLS LAST LIMIT 1`,
    [email, exceptId],
  );
  return result.rows[0] ? String(result.rows[0].id) : null;
}

/** Links the question they came from, and any other unlinked question from the same email. */
async function linkQuestions(db: Queryable, contactId: string, inquiryId: string | null, email: string | null, by: string): Promise<void> {
  const linked = await db.query(
    `UPDATE inquiries SET contact_id = $1, updated_by = $4, updated_at = now()
     WHERE contact_id IS NULL AND (id = $2::uuid OR lower(from_email) = $3) RETURNING id`,
    [contactId, inquiryId, email, by],
  );
  for (const row of linked.rows) await addAudit(db, 'inquiry', String(row.id), 'update', { contact_id: { from: null, to: contactId } }, by);
}

/** `inquiryId` is the Inbox question the contact was made from. */
export async function createContact(db: Queryable, input: ContactProfileInput, inquiryId: string | null, by: string): Promise<SaveContactResult> {
  // The seller sync takes the same lock, so neither can add this email behind the other's back.
  await lockContacts(db);
  if (inquiryId) {
    const question = (await db.query(`SELECT contact_id FROM inquiries WHERE id = $1 FOR UPDATE`, [inquiryId])).rows[0];
    if (!question) return { status: 'question-missing' };
    if (question.contact_id) return { status: 'question-linked' };
  }
  const existing = await ownerOfEmail(db, input.email);
  if (existing && !inquiryId) return { status: 'email-taken' };
  if (existing) {
    await linkQuestions(db, existing, inquiryId, input.email, by);
    return { status: 'linked', id: existing };
  }
  const row = profileRow(input);
  const columns = Object.keys(row);
  const inserted = await db.query(
    `INSERT INTO contacts (${columns.join(', ')}, profile_saved_by, profile_saved_at)
     VALUES (${columns.map((_, index) => `$${index + 2}`).join(', ')}, $1, now()) RETURNING id`,
    [by, ...Object.values(row)],
  );
  const id = String(inserted.rows[0].id);
  await addAudit(db, 'contact', id, 'create', row, by);
  await linkQuestions(db, id, inquiryId, input.email, by);
  return { status: 'saved', id };
}

/** Saves the fields that changed, with their history. */
export async function updateContact(db: Queryable, id: string, input: ContactProfileInput, by: string): Promise<SaveContactResult> {
  await lockContacts(db);
  const before = (await db.query(`SELECT to_jsonb(c) AS row FROM contacts c WHERE id = $1 AND merged_into IS NULL FOR UPDATE`, [id])).rows[0]?.row as Row | undefined;
  if (!before) return { status: 'missing' };
  // An unchanged email keeps the spelling the seller sync stored.
  const next = { ...profileRow(input), ...(String(before.email ?? '').toLowerCase() === (input.email ?? '') ? { email: before.email ?? null } : {}) };
  if (next.email !== (before.email ?? null)) {
    // The sync finds a seller's contact by email: with a new one it would make a second contact and move their items there.
    if ((await db.query(`SELECT 1 FROM items WHERE seller_contact_id = $1 LIMIT 1`, [id])).rows[0]) return { status: 'email-in-use' };
    if (await ownerOfEmail(db, input.email, id)) return { status: 'email-taken' };
  }
  const changed = Object.entries(next).filter(([column, value]) => JSON.stringify(before[column] ?? null) !== JSON.stringify(value));
  if (changed.length === 0 && before.profile_saved_at) return { status: 'saved', id };
  await db.query(
    `UPDATE contacts SET ${changed.map(([column], index) => `${column} = $${index + 3}, `).join('')}profile_saved_by = $2, profile_saved_at = now(), updated_at = now() WHERE id = $1`,
    [id, by, ...changed.map(([, value]) => value)],
  );
  await addAudit(db, 'contact', id, 'update', Object.fromEntries(changed.map(([column, value]) => [column, { from: before[column] ?? null, to: value }])), by);
  return { status: 'saved', id };
}

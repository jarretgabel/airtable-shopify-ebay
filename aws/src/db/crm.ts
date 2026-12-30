import type { ContactProfileInput, ContactType } from './crmContacts.js';
import { onMailingList } from './mailingList.js';
import { KEPT_CONTACT_ID, type Queryable } from './sellersSummary.js';

export const INTERACTION_KINDS = ['email', 'call', 'text', 'visit', 'note', 'other'] as const;
export type InteractionKind = (typeof INTERACTION_KINDS)[number];

export interface ContactListRow {
  id: string;
  email: string | null;
  name: string | null;
  location: string | null;
  /** Addresses of the contacts merged into this one, so their purchases show here too. */
  mergedEmails: string[];
  /** The types staff picked. Seller and buyer also show from sales history. */
  types: ContactType[];
  itemCount: number;
  openFollowUps: number;
}

export interface ContactDetail {
  contact: {
    id: string; email: string | null; name: string | null; phone: string | null; location: string | null; mailingListOptIn: boolean;
    /** When staff took them off the mailing list; null if they never left or have joined again. */
    mailingListLeftAt: string | null;
    /** Addresses of the contacts merged into this one. */
    mergedEmails: string[];
    /** What staff saved, or null until they do. */
    profile: Omit<ContactProfileInput, 'email'> | null;
  };
  items: Array<{ recordId: string | null; sku: string | null; make: string | null; model: string | null; status: string | null }>;
  interactions: Array<{ id: string; kind: InteractionKind; occurredAt: string; summary: string | null; createdBy: string | null }>;
  followUps: Array<{ id: string; dueAt: string; status: string; note: string | null }>;
}

/** `id` is the kept contact's id, as SQL. */
const mergedEmails = (id: string): string => `ARRAY(SELECT m.email FROM contacts m WHERE m.merged_into = ${id} AND m.email IS NOT NULL ORDER BY m.email) AS merged_emails`;

const iso = (value: unknown): string => new Date(value as string | Date).toISOString();
const text = (value: unknown): string | null => (value == null ? null : String(value));

/** Merged contacts are left out, but searching for one's details finds the contact that was kept. */
export async function listContacts(db: Queryable, search = '', limit = 50): Promise<ContactListRow[]> {
  const rowLimit = Math.min(Math.max(Math.trunc(limit) || 50, 1), 200);
  const pattern = `%${search.trim().replace(/[\\%_]/g, '\\$&')}%`;
  const result = await db.query(
    `SELECT c.id, c.email, c.name, c.location, c.types, ${mergedEmails('c.id')},
            (SELECT count(*)::int FROM items i WHERE i.seller_contact_id = c.id AND i.deleted_at IS NULL) AS item_count,
            (SELECT count(*)::int FROM follow_ups f WHERE f.contact_id = c.id AND f.status = 'open') AS open_follow_ups
     FROM contacts c
     WHERE c.merged_into IS NULL AND EXISTS (
       SELECT 1 FROM contacts m WHERE (m.id = c.id OR m.merged_into = c.id)
         AND (m.email ILIKE $1 OR m.name ILIKE $1 OR m.company ILIKE $1 OR m.phone ILIKE $1 OR m.mobile_phone ILIKE $1 OR m.office_phone ILIKE $1)
     )
     ORDER BY open_follow_ups DESC, item_count DESC, c.email, c.id
     LIMIT $2`,
    [pattern, rowLimit],
  );
  return result.rows.map((r) => ({
    id: String(r.id), email: text(r.email), name: text(r.name), location: text(r.location), mergedEmails: r.merged_emails as string[], types: r.types as ContactType[],
    itemCount: Number(r.item_count), openFollowUps: Number(r.open_follow_ups),
  }));
}

/** An old link to a merged contact opens the one that was kept. */
export async function getContactDetail(db: Queryable, requestedId: string): Promise<ContactDetail | null> {
  const contact = await db.query(
    `SELECT id, email, name, best_phone, location, ${onMailingList('contacts.id')} AS mailing_list_opt_in,
            (SELECT max(m.mailing_list_left_at) FROM contacts m WHERE m.id = contacts.id OR m.merged_into = contacts.id) AS mailing_list_left_at, first_name, last_name, company, mobile_phone, office_phone, types, profile_saved_at, ${mergedEmails('contacts.id')}
     FROM contacts WHERE id = (SELECT ${KEPT_CONTACT_ID} FROM contacts WHERE id = $1)`, [requestedId],
  );
  const c = contact.rows[0];
  if (!c) return null;
  const contactId = String(c.id);
  const items = await db.query(
    `SELECT source_record_id, sku, make, model, workflow_status FROM items
     WHERE seller_contact_id = $1 AND deleted_at IS NULL ORDER BY source_created_at DESC NULLS LAST LIMIT 100`, [contactId],
  );
  const interactions = await db.query(
    `SELECT id, kind, occurred_at, summary, created_by FROM interactions WHERE contact_id = $1 ORDER BY occurred_at DESC LIMIT 100`, [contactId],
  );
  const followUps = await db.query(
    `SELECT id, due_at, status, note FROM follow_ups WHERE contact_id = $1 ORDER BY (status = 'open') DESC, due_at DESC LIMIT 100`, [contactId],
  );
  return {
    contact: {
      id: contactId, email: text(c.email), name: text(c.name), phone: text(c.best_phone), location: text(c.location), mailingListOptIn: c.mailing_list_opt_in === true,
      mailingListLeftAt: c.mailing_list_left_at && c.mailing_list_opt_in !== true ? iso(c.mailing_list_left_at) : null, mergedEmails: c.merged_emails as string[],
      profile: c.profile_saved_at ? {
        firstName: text(c.first_name), lastName: text(c.last_name), company: text(c.company),
        mobilePhone: text(c.mobile_phone), officePhone: text(c.office_phone), types: c.types as ContactType[],
      } : null,
    },
    items: items.rows.map((r) => ({ recordId: text(r.source_record_id), sku: text(r.sku), make: text(r.make), model: text(r.model), status: text(r.workflow_status) })),
    interactions: interactions.rows.map((r) => ({ id: String(r.id), kind: r.kind as InteractionKind, occurredAt: iso(r.occurred_at), summary: text(r.summary), createdBy: text(r.created_by) })),
    followUps: followUps.rows.map((r) => ({ id: String(r.id), dueAt: iso(r.due_at), status: String(r.status), note: text(r.note) })),
  };
}

export async function addInteraction(db: Queryable, contactId: string, kind: InteractionKind, summary: string, createdBy: string): Promise<boolean> {
  const result = await db.query(
    `INSERT INTO interactions (contact_id, kind, summary, created_by)
     SELECT id, $2, $3, $4 FROM contacts WHERE id = $1 RETURNING id`,
    [contactId, kind, summary, createdBy],
  );
  return result.rows.length > 0;
}

export async function addFollowUp(db: Queryable, contactId: string, dueAt: string, note: string, createdBy: string): Promise<boolean> {
  const result = await db.query(
    `INSERT INTO follow_ups (contact_id, due_at, note, created_by)
     SELECT id, $2::timestamptz, $3, $4 FROM contacts WHERE id = $1 RETURNING id`,
    [contactId, dueAt, note, createdBy],
  );
  return result.rows.length > 0;
}

/** Only open follow-ups can be closed; returns false when the id is unknown or already closed. */
export async function closeFollowUp(db: Queryable, followUpId: string, status: 'done' | 'cancelled'): Promise<boolean> {
  const result = await db.query(
    `UPDATE follow_ups SET status = $2, completed_at = now() WHERE id = $1 AND status = 'open' RETURNING id`,
    [followUpId, status],
  );
  return result.rows.length > 0;
}

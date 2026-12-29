import type { CrmEntity } from './crmHistory.js';
import { LEAD_REQUEST } from './crmLeads.js';
import type { Queryable } from './sellersSummary.js';

export interface DueFollowUp {
  id: string;
  /** Null for someone who isn't a saved contact. */
  contactId: string | null;
  contactEmail: string | null;
  contactName: string | null;
  dealId: string | null;
  /** What the Leads page calls the lead: its quote request key, or its id when it was added by hand. */
  leadKey: string | null;
  /** The deal or lead it is about. */
  title: string | null;
  owner: string | null;
  dueAt: string;
  note: string | null;
}

export interface RecordFollowUp { id: string; dueAt: string; note: string | null; owner: string | null; createdBy: string | null }

/** The most one request returns, soonest first. */
export const FOLLOW_UP_LIMIT = 200;

const iso = (value: unknown): string => new Date(value as string | Date).toISOString();
const text = (value: unknown): string | null => (value == null ? null : String(value));

/** Open follow-ups that are late, due now or due in the next `days`. One on a lead that became a deal points to the deal. */
export async function listDueFollowUps(db: Queryable, days = 0): Promise<DueFollowUp[]> {
  const result = await db.query(
    `SELECT f.id, f.due_at, f.note, f.owner_email, c.id AS contact_id, d.id AS deal_id,
       coalesce(c.email, d.email, l.email, k.request_email) AS email, coalesce(c.name, d.person_name, l.person_name, k.request_name) AS name,
       coalesce(d.title, l.title, k.request_title) AS title, coalesce(k.submission_key, l.id::text) AS lead_key
     FROM follow_ups f
     LEFT JOIN crm_leads l ON l.id = f.lead_id
     LEFT JOIN crm_deals d ON d.archived_at IS NULL AND (d.id = f.deal_id OR (f.deal_id IS NULL AND d.lead_id = f.lead_id))
     LEFT JOIN contacts c ON c.id = coalesce(d.contact_id, f.contact_id, l.contact_id)
     ${LEAD_REQUEST}
     WHERE f.status = 'open' AND f.due_at <= now() + make_interval(days => $1)
     ORDER BY f.due_at, f.id LIMIT ${FOLLOW_UP_LIMIT}`,
    [days],
  );
  return result.rows.map((r) => ({
    id: String(r.id), contactId: text(r.contact_id), contactEmail: text(r.email), contactName: text(r.name), dealId: text(r.deal_id), leadKey: text(r.lead_key),
    title: text(r.title), owner: text(r.owner_email), dueAt: iso(r.due_at), note: text(r.note),
  }));
}

const ABOUT: Record<CrmEntity, string> = {
  lead: 'f.lead_id = $1',
  // A deal also shows what was set on the lead it came from.
  deal: '(f.deal_id = $1 OR f.lead_id = (SELECT lead_id FROM crm_deals WHERE id = $1))',
};

/** The open follow-ups on one lead or deal, soonest first. */
export async function listRecordFollowUps(db: Queryable, entity: CrmEntity, id: string): Promise<RecordFollowUp[]> {
  const result = await db.query(
    `SELECT f.id, f.due_at, f.note, f.owner_email, f.created_by FROM follow_ups f WHERE f.status = 'open' AND ${ABOUT[entity]} ORDER BY f.due_at, f.id LIMIT ${FOLLOW_UP_LIMIT}`, [id],
  );
  return result.rows.map((r) => ({ id: String(r.id), dueAt: iso(r.due_at), note: text(r.note), owner: text(r.owner_email), createdBy: text(r.created_by) }));
}

/** Also filed under the record's contact, when it has one, so it shows on that person's page. */
export async function addRecordFollowUp(db: Queryable, entity: CrmEntity, id: string, input: { dueAt: string; note: string; owner: string | null }, by: string): Promise<void> {
  await db.query(
    `INSERT INTO follow_ups (${entity}_id, contact_id, due_at, note, owner_email, created_by) SELECT id, contact_id, $2::timestamptz, $3, $4, $5 FROM crm_${entity}s WHERE id = $1`,
    [id, input.dueAt, input.note, input.owner, by],
  );
}

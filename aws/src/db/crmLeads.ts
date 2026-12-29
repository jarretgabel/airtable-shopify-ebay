import type { InteractionKind } from './crm.js';
import { addAudit, addStatusChange, contactForEmail } from './crmHistory.js';
import type { Queryable } from './sellersSummary.js';

export const LEAD_STATUSES = ['new', 'working', 'follow-up-1', 'follow-up-2', 'unqualified', 'converted'] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export interface CrmLead {
  id: string;
  /** What the screens group a quote request by: its current Pick Up ID, or its record id. Null for a lead added by hand. */
  submissionKey: string | null;
  status: LeadStatus;
  reason: string | null;
  owner: string | null;
  statusChangedAt: string;
  /** The newest call, email, text or visit logged on the lead or its contact. */
  lastContactAt: string | null;
  contactId: string | null;
  /** The deal made from it, once it is converted. */
  dealId: string | null;
  title: string | null;
  personName: string | null;
  email: string | null;
  phone: string | null;
  zipCode: string | null;
  source: string | null;
  createdAt: string;
}

export interface HandLeadInput {
  title: string;
  personName: string;
  email: string | null;
  phone: string | null;
  zipCode: string | null;
  source: string;
}

export interface LeadChanges { status?: LeadStatus; reason?: string | null; owner?: string | null }

export interface LeadInteraction {
  id: string;
  kind: InteractionKind;
  occurredAt: string;
  summary: string | null;
  createdBy: string | null;
  important: boolean;
  mentions: string[];
}

export interface StatusEvent { entity: 'lead' | 'deal'; entityId: string; fromStatus: string | null; toStatus: string; changedAt: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const iso = (value: unknown): string => new Date(value as string | Date).toISOString();
const text = (value: unknown): string | null => (value == null ? null : String(value));

/** The quote request behind lead `l`, joined as `k`. Every column is null for a lead added by hand. */
export const LEAD_REQUEST = `
  LEFT JOIN LATERAL (
    SELECT coalesce(nullif(btrim(r.fields->>'Pick Up ID'), ''), li.record_id) AS submission_key,
      nullif(btrim(r.fields->>'Acquired From'), '') AS request_name, nullif(btrim(r.fields->>'Seller Email'), '') AS request_email,
      nullif(btrim(concat_ws(' ', r.fields->>'Make', r.fields->>'Model')), '') AS request_title
    FROM crm_lead_items li
    LEFT JOIN records r ON r.base_id = li.base_id AND r.table_id = li.table_id AND r.record_id = li.record_id AND r.deleted_at IS NULL
    WHERE li.lead_id = l.id ORDER BY (r.record_id IS NULL), li.record_id LIMIT 1
  ) k ON true`;

const SELECT_LEADS = `
  SELECT l.*, k.submission_key, c.last_contact_at,
    (SELECT d.id FROM crm_deals d WHERE d.lead_id = l.id AND d.archived_at IS NULL) AS deal_id
  FROM crm_leads l
  ${LEAD_REQUEST}
  LEFT JOIN LATERAL (
    SELECT max(i.occurred_at) AS last_contact_at FROM interactions i
    WHERE i.kind IN ('email', 'call', 'text', 'visit') AND (i.lead_id = l.id OR i.contact_id = l.contact_id)
  ) c ON true
  WHERE l.archived_at IS NULL`;

function mapLead(row: Record<string, unknown>): CrmLead {
  return {
    id: String(row.id), submissionKey: text(row.submission_key), status: row.status as LeadStatus, reason: text(row.reason),
    owner: text(row.owner_email), statusChangedAt: iso(row.status_changed_at), lastContactAt: row.last_contact_at ? iso(row.last_contact_at) : null,
    contactId: text(row.contact_id), dealId: text(row.deal_id), title: text(row.title), personName: text(row.person_name), email: text(row.email), phone: text(row.phone),
    zipCode: text(row.zip_code), source: text(row.source), createdAt: iso(row.created_at),
  };
}

const audit = (db: Queryable, id: string, op: 'create' | 'update', fields: Record<string, unknown>, by: string) => addAudit(db, 'lead', id, op, fields, by);
const addStatusEvent = (db: Queryable, id: string, from: string | null, to: string, reason: string | null, by: string) => addStatusChange(db, 'lead', id, from, to, reason, by);

/** Oldest change first: if two saved leads now share a Pick Up ID, the screens keep the last one they read. */
export async function listLeads(db: Queryable): Promise<CrmLead[]> {
  return (await db.query(`${SELECT_LEADS} ORDER BY l.status_changed_at, l.id`)).rows.map(mapLead);
}

export async function getLead(db: Queryable, id: string): Promise<CrmLead | null> {
  const row = (await db.query(`${SELECT_LEADS} AND l.id = $1`, [id])).rows[0];
  return row ? mapLead(row) : null;
}

/** The live quote request items behind a key, oldest first. */
async function itemsForKey(db: Queryable, key: string) {
  return (await db.query(
    `SELECT r.base_id, r.table_id, r.record_id, r.source_created_at, i.seller_contact_id, li.lead_id
     FROM records r
     LEFT JOIN items i ON i.source_record_id = r.record_id
     LEFT JOIN crm_lead_items li ON li.base_id = r.base_id AND li.table_id = r.table_id AND li.record_id = r.record_id
     WHERE r.deleted_at IS NULL AND r.fields ? 'Workflow Status' AND (r.record_id = $1 OR btrim(r.fields->>'Pick Up ID') = $1)
     ORDER BY r.source_created_at NULLS LAST, r.record_id`,
    [key],
  )).rows;
}

async function newestLead(db: Queryable, ids: unknown[]): Promise<string | null> {
  if (ids.length === 0) return null;
  const result = await db.query(
    `SELECT id FROM crm_leads WHERE id = ANY($1::uuid[]) AND archived_at IS NULL ORDER BY status_changed_at DESC, id DESC LIMIT 1`, [ids],
  );
  return text(result.rows[0]?.id);
}

/** The saved lead for a lead id or a quote request key, or null when nobody has worked on it yet. */
export async function findLeadId(db: Queryable, key: string): Promise<string | null> {
  if (UUID.test(key)) {
    const id = await newestLead(db, [key]);
    if (id) return id;
  }
  const items = await itemsForKey(db, key);
  return newestLead(db, items.map((item) => item.lead_id).filter(Boolean));
}

/**
 * Like findLeadId, but saves a "new" lead for a quote request that has none. Null when the key matches nothing.
 * Run it in a transaction: the lock stops two people creating the same lead.
 */
export async function ensureLead(db: Queryable, key: string, by: string): Promise<string | null> {
  if (UUID.test(key)) {
    const id = await newestLead(db, [key]);
    if (id) return id;
  }
  await db.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`crm-lead:${key}`]);
  const items = await itemsForKey(db, key);
  if (items.length === 0) return null;

  let id = await newestLead(db, items.map((item) => item.lead_id).filter(Boolean));
  if (!id) {
    // It has been "new" since the seller sent it, not since this save.
    const created = await db.query(
      `INSERT INTO crm_leads (status_changed_at, contact_id, created_by, updated_by) VALUES (coalesce($1::timestamptz, now()), $2, $3, $3) RETURNING id`,
      [items[0].source_created_at ?? null, items.find((item) => item.seller_contact_id)?.seller_contact_id ?? null, by],
    );
    id = String(created.rows[0].id);
    await audit(db, id, 'create', { submissionKey: key }, by);
  }
  const loose = items.filter((item) => !item.lead_id);
  await db.query(
    `INSERT INTO crm_lead_items (base_id, table_id, record_id, lead_id)
     SELECT b, t, r, $4 FROM unnest($1::text[], $2::text[], $3::text[]) AS x (b, t, r) ON CONFLICT DO NOTHING`,
    [loose.map((item) => item.base_id), loose.map((item) => item.table_id), loose.map((item) => item.record_id), id],
  );
  return id;
}

export async function createHandLead(db: Queryable, input: HandLeadInput, by: string): Promise<string> {
  const result = await db.query(
    `INSERT INTO crm_leads (by_hand, title, person_name, email, phone, zip_code, source, contact_id, created_by, updated_by)
     VALUES (true, $1, $2, $3, $4, $5, $6, ${contactForEmail('$3')}, $7, $7)
     RETURNING id`,
    [input.title, input.personName, input.email, input.phone, input.zipCode, input.source, by],
  );
  const id = String(result.rows[0].id);
  await audit(db, id, 'create', { ...input }, by);
  await addStatusEvent(db, id, null, 'new', null, by);
  return id;
}

/** Corrects a lead typed in by hand. False for a quote request, whose details live on its items. Run it in a transaction. */
export async function updateHandLead(db: Queryable, id: string, input: HandLeadInput, by: string): Promise<boolean> {
  const before = (await db.query(`SELECT by_hand, title, person_name, email, phone, zip_code, source FROM crm_leads WHERE id = $1 FOR UPDATE`, [id])).rows[0];
  if (!before?.by_hand) return false;
  const next = { title: input.title, person_name: input.personName, email: input.email, phone: input.phone, zip_code: input.zipCode, source: input.source };
  const changed = Object.entries(next).filter(([column, value]) => text(before[column]) !== value);
  if (changed.length === 0) return true;
  // A new email can belong to a different contact.
  await db.query(
    `UPDATE crm_leads SET title = $2, person_name = $3, phone = $5, zip_code = $6, source = $7, updated_by = $8, updated_at = now(),
       contact_id = CASE WHEN email IS DISTINCT FROM $4 THEN ${contactForEmail('$4')} ELSE contact_id END, email = $4
     WHERE id = $1`,
    [id, next.title, next.person_name, next.email, next.phone, next.zip_code, next.source, by],
  );
  await audit(db, id, 'update', Object.fromEntries(changed.map(([column, value]) => [column, { from: before[column] ?? null, to: value }])), by);
  return true;
}

/** Saves what changed, with its history. Run it in a transaction. */
export async function updateLead(db: Queryable, id: string, changes: LeadChanges, by: string): Promise<void> {
  const before = (await db.query(`SELECT status, reason, owner_email FROM crm_leads WHERE id = $1 FOR UPDATE`, [id])).rows[0];
  if (!before) return;
  const status = changes.status ?? String(before.status);
  const next = {
    status,
    // A reason only belongs to an unqualified lead.
    reason: status === 'unqualified' ? changes.reason ?? text(before.reason) : null,
    owner_email: changes.owner === undefined ? text(before.owner_email) : changes.owner,
  };
  const changed = Object.entries(next).filter(([column, value]) => text(before[column]) !== value);
  if (changed.length === 0) return;
  await db.query(
    `UPDATE crm_leads SET status = $2, reason = $3, owner_email = $4, updated_by = $5, updated_at = now(),
       status_changed_at = CASE WHEN status <> $2 THEN now() ELSE status_changed_at END
     WHERE id = $1`,
    [id, next.status, next.reason, next.owner_email, by],
  );
  await audit(db, id, 'update', Object.fromEntries(changed.map(([column, value]) => [column, { from: before[column] ?? null, to: value }])), by);
  if (status !== before.status) await addStatusEvent(db, id, String(before.status), status, next.reason, by);
}

export const mapInteraction = (row: Record<string, unknown>): LeadInteraction => ({
  id: String(row.id), kind: row.kind as InteractionKind, occurredAt: iso(row.occurred_at), summary: text(row.summary),
  createdBy: text(row.created_by), important: row.important === true, mentions: row.mentions as string[],
});

export async function listLeadInteractions(db: Queryable, leadId: string): Promise<LeadInteraction[]> {
  const result = await db.query(
    `SELECT id, kind, occurred_at, summary, created_by, important, mentions FROM interactions WHERE lead_id = $1 ORDER BY occurred_at DESC, id LIMIT 200`, [leadId],
  );
  return result.rows.map(mapInteraction);
}

/** Also filed under the lead's contact, when it has one, so it shows in that person's history. */
export async function addLeadInteraction(
  db: Queryable, leadId: string, input: { kind: InteractionKind; summary: string; important: boolean; mentions: string[] }, by: string,
): Promise<void> {
  await db.query(
    `INSERT INTO interactions (lead_id, contact_id, kind, summary, important, mentions, created_by)
     SELECT id, contact_id, $2, $3, $4, $5, $6 FROM crm_leads WHERE id = $1`,
    [leadId, input.kind, input.summary, input.important, input.mentions, by],
  );
}

export async function listStatusEvents(db: Queryable, from: string | null, to: string | null): Promise<StatusEvent[]> {
  const result = await db.query(
    `SELECT entity, entity_id, from_status, to_status, changed_at FROM crm_status_events
     WHERE ($1::timestamptz IS NULL OR changed_at >= $1) AND ($2::timestamptz IS NULL OR changed_at < $2)
     ORDER BY changed_at DESC, id DESC LIMIT 5000`,
    [from, to],
  );
  return result.rows.map((row) => ({
    entity: row.entity as StatusEvent['entity'], entityId: String(row.entity_id), fromStatus: text(row.from_status), toStatus: String(row.to_status), changedAt: iso(row.changed_at),
  }));
}

import type { InteractionKind } from './crm.js';
import { addAudit, addStatusChange, contactForEmail } from './crmHistory.js';
import { mapInteraction, updateLead, type LeadInteraction } from './crmLeads.js';
import type { Queryable } from './sellersSummary.js';

/** Every stage by track, the closed ones last. Keep in step with crm_deals_stage_check and `TRACK_STAGES` in the screens. */
export const DEAL_STAGES = {
  buy: ['potential', 'quote-sent', 'follow-up-1', 'follow-up-2', 'follow-up-3', 'follow-up-4', 'follow-up-5', 'accepted', 'scheduled', 'picked-up', 'won', 'unqualified', 'lost'],
  sell: ['new', 'contacted', 'quoted', 'won', 'lost'],
} as const;
export type DealTrack = keyof typeof DEAL_STAGES;
export type DealStage = (typeof DEAL_STAGES)[DealTrack][number];

/** Closing a deal this way needs a reason. */
export const REASON_STAGES: readonly string[] = ['unqualified', 'lost'];
export const CLOSED_STAGES: readonly string[] = ['won', ...REASON_STAGES];

export interface CrmDeal {
  id: string;
  track: DealTrack;
  stage: DealStage;
  title: string;
  contactId: string | null;
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  valueCents: number | null;
  owner: string | null;
  nextStep: string | null;
  /** YYYY-MM-DD */
  expectedOn: string | null;
  leadId: string | null;
  inquiryId: string | null;
  source: string | null;
  closeReason: string | null;
  itemRecordIds: string[];
  notes: string | null;
  stageChangedAt: string;
  /** The newest call, email, text or visit logged on the deal, its lead or its contact. */
  lastContactAt: string | null;
  createdAt: string;
}

/** What the deal form edits. */
export interface DealFields {
  track: DealTrack;
  stage: DealStage;
  closeReason: string | null;
  title: string;
  valueCents: number | null;
  expectedOn: string | null;
  contactId: string | null;
  personName: string | null;
  owner: string | null;
  nextStep: string | null;
  source: string | null;
  notes: string | null;
}

export interface NewDeal extends DealFields { email: string | null; phone: string | null; inquiryId: string | null; itemRecordIds: string[] }

const iso = (value: unknown): string => new Date(value as string | Date).toISOString();
const text = (value: unknown): string | null => (value == null ? null : String(value));

const SELECT_DEALS = `
  SELECT d.*, d.expected_on::text AS expected_day, coalesce(c.name, d.person_name) AS contact_name,
    coalesce(c.email, d.email) AS contact_email, coalesce(c.best_phone, d.phone) AS contact_phone, last.at AS last_contact_at,
    ARRAY(SELECT i.record_id FROM crm_deal_items i WHERE i.deal_id = d.id ORDER BY i.record_id) AS item_record_ids
  FROM crm_deals d
  LEFT JOIN contacts c ON c.id = d.contact_id
  LEFT JOIN LATERAL (
    SELECT max(i.occurred_at) AS at FROM interactions i
    WHERE i.kind IN ('email', 'call', 'text', 'visit') AND (i.deal_id = d.id OR i.lead_id = d.lead_id OR i.contact_id = d.contact_id)
  ) last ON true
  WHERE d.archived_at IS NULL`;

function mapDeal(row: Record<string, unknown>): CrmDeal {
  return {
    id: String(row.id), track: row.track as DealTrack, stage: row.stage as DealStage, title: String(row.title), contactId: text(row.contact_id),
    contactName: text(row.contact_name), contactEmail: text(row.contact_email), contactPhone: text(row.contact_phone),
    valueCents: row.value_cents == null ? null : Number(row.value_cents), owner: text(row.owner_email), nextStep: text(row.next_step),
    expectedOn: text(row.expected_day), leadId: text(row.lead_id), inquiryId: text(row.inquiry_id), source: text(row.source),
    closeReason: text(row.close_reason), itemRecordIds: row.item_record_ids as string[], notes: text(row.notes), stageChangedAt: iso(row.stage_changed_at),
    lastContactAt: row.last_contact_at ? iso(row.last_contact_at) : null, createdAt: iso(row.created_at),
  };
}

export async function listDeals(db: Queryable): Promise<CrmDeal[]> {
  return (await db.query(`${SELECT_DEALS} ORDER BY d.created_at DESC, d.id`)).rows.map(mapDeal);
}

export async function getDeal(db: Queryable, id: string): Promise<CrmDeal | null> {
  const row = (await db.query(`${SELECT_DEALS} AND d.id = $1`, [id])).rows[0];
  return row ? mapDeal(row) : null;
}

/** The deal already made from a lead. Locks the lead, so two people can't both make one. */
export async function findLeadDeal(db: Queryable, leadId: string): Promise<string | null> {
  await db.query(`SELECT id FROM crm_leads WHERE id = $1 FOR UPDATE`, [leadId]);
  return text((await db.query(`SELECT id FROM crm_deals WHERE lead_id = $1 AND archived_at IS NULL`, [leadId])).rows[0]?.id);
}

/** Which of these workflow records don't exist. */
export async function missingRecords(db: Queryable, recordIds: string[]): Promise<string[]> {
  if (recordIds.length === 0) return [];
  const result = await db.query(
    `SELECT x.id FROM unnest($1::text[]) AS x (id) WHERE NOT EXISTS (SELECT 1 FROM records r WHERE r.record_id = x.id AND r.deleted_at IS NULL)`, [recordIds],
  );
  return result.rows.map((row) => String(row.id));
}

/** Saves a deal with its first history row. One made from a lead also marks that lead as converted. Run it in a transaction. */
export async function createDeal(db: Queryable, input: NewDeal, leadId: string | null, by: string): Promise<string> {
  const result = await db.query(
    `INSERT INTO crm_deals (track, stage, close_reason, title, value_cents, expected_on, contact_id, person_name, email, phone,
       lead_id, inquiry_id, owner_email, next_step, source, notes, created_by, updated_by)
     VALUES ($1, $2, $3, $4, $5, $6, coalesce($7::uuid, (SELECT contact_id FROM crm_leads WHERE id = $11), ${contactForEmail('$9')}), $8, $9, $10,
       $11, $12, $13, $14, $15, $16, $17, $17)
     RETURNING id`,
    [input.track, input.stage, input.closeReason, input.title, input.valueCents, input.expectedOn, input.contactId, input.personName, input.email, input.phone,
      leadId, input.inquiryId, input.owner, input.nextStep, input.source, input.notes, by],
  );
  const id = String(result.rows[0].id);
  await db.query(`INSERT INTO crm_deal_items (deal_id, record_id) SELECT $1, r FROM unnest($2::text[]) AS x (r) ON CONFLICT DO NOTHING`, [id, input.itemRecordIds]);
  await addAudit(db, 'deal', id, 'create', { ...input, leadId }, by);
  await addStatusChange(db, 'deal', id, null, input.stage, input.closeReason, by);
  if (leadId) await updateLead(db, leadId, { status: 'converted' }, by);
  return id;
}

const COLUMNS: Record<keyof DealFields, string> = {
  track: 'track', stage: 'stage', closeReason: 'close_reason', title: 'title', valueCents: 'value_cents', expectedOn: 'expected_on', contactId: 'contact_id',
  personName: 'person_name', owner: 'owner_email', nextStep: 'next_step', source: 'source', notes: 'notes',
};

/** Saves what changed, with its history. Run it in a transaction. */
export async function updateDeal(db: Queryable, id: string, changes: Partial<DealFields>, by: string): Promise<void> {
  const before = (await db.query(`SELECT *, expected_on::text AS expected_on FROM crm_deals WHERE id = $1 FOR UPDATE`, [id])).rows[0];
  if (!before) return;
  const next: Record<string, unknown> = Object.fromEntries(Object.entries(changes).map(([key, value]) => [COLUMNS[key as keyof DealFields], value]));
  // A reason only belongs to a deal that closed without a sale.
  if (!REASON_STAGES.includes(String(next.stage ?? before.stage))) next.close_reason = null;
  // The email and phone typed for one person don't carry over to the next.
  if (before.contact_id && next.contact_id !== undefined && next.contact_id !== before.contact_id) Object.assign(next, { email: null, phone: null });
  const changed = Object.entries(next).filter(([column, value]) => text(before[column]) !== text(value));
  if (changed.length === 0) return;
  const moved = changed.some(([column]) => column === 'stage');
  const sets = changed.map(([column], index) => `${column} = $${index + 3}`);
  await db.query(
    `UPDATE crm_deals SET ${[...sets, 'updated_by = $2', 'updated_at = now()', ...(moved ? ['stage_changed_at = now()'] : [])].join(', ')} WHERE id = $1`,
    [id, by, ...changed.map(([, value]) => value)],
  );
  await addAudit(db, 'deal', id, 'update', Object.fromEntries(changed.map(([column, value]) => [column, { from: before[column] ?? null, to: value }])), by);
  if (moved) await addStatusChange(db, 'deal', id, String(before.stage), String(next.stage), text(next.close_reason), by);
}

/** Notes on the deal, and on the lead it came from. */
export async function listDealInteractions(db: Queryable, dealId: string): Promise<LeadInteraction[]> {
  const result = await db.query(
    `SELECT i.id, i.kind, i.occurred_at, i.summary, i.created_by, i.important, i.mentions FROM interactions i JOIN crm_deals d ON d.id = $1
     WHERE i.deal_id = d.id OR i.lead_id = d.lead_id ORDER BY i.occurred_at DESC, i.id LIMIT 200`, [dealId],
  );
  return result.rows.map(mapInteraction);
}

/** Also filed under the deal's contact, when it has one, so it shows in that person's history. */
export async function addDealInteraction(
  db: Queryable, dealId: string, input: { kind: InteractionKind; summary: string; important: boolean; mentions: string[] }, by: string,
): Promise<void> {
  await db.query(
    `INSERT INTO interactions (deal_id, contact_id, kind, summary, important, mentions, created_by)
     SELECT id, contact_id, $2, $3, $4, $5, $6 FROM crm_deals WHERE id = $1`,
    [dealId, input.kind, input.summary, input.important, input.mentions, by],
  );
}

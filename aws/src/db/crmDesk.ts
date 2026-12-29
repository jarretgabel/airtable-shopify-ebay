import { addAudit, contactForEmail } from './crmHistory.js';
import type { Queryable } from './sellersSummary.js';

/** Pickups (#88), trade-ins (#89) and questions logged in the Inbox (#82). */

export const TRADE_IN_STAGES = ['requested', 'evaluating', 'offered', 'accepted', 'declined'] as const;
export type TradeInStage = (typeof TRADE_IN_STAGES)[number];
export const INQUIRY_CHANNELS = ['ebay', 'shopify', 'email', 'phone', 'web', 'other'] as const;
export type InquiryChannel = (typeof INQUIRY_CHANNELS)[number];
export const INQUIRY_STATUSES = ['open', 'answered', 'closed'] as const;
export type InquiryStatus = (typeof INQUIRY_STATUSES)[number];

/** Who it is about: a contact, or a name when they aren't one yet. */
interface Person { contactId: string | null; personName: string | null }

export interface PickupInput extends Person {
  phone: string | null; address: string; day: string | null; window: string | null; items: string; crew: string | null; notes: string | null;
}
/** "open" puts a finished pickup back on the schedule. */
export interface PickupChanges { details?: PickupInput; status?: 'open' | 'done' | 'cancelled' }
export interface TradeInInput extends Person {
  tradingIn: string; toward: string | null; offerCents: number | null; stage: TradeInStage; owner: string | null; notes: string | null;
}
export interface InquiryInput {
  channel: InquiryChannel; fromName: string | null; fromEmail: string | null; fromPhone: string | null; subject: string | null; message: string;
}
export interface InquiryChanges { status?: InquiryStatus; owner?: string | null }

type Row = Record<string, unknown>;
interface Kind { table: 'crm_pickups' | 'crm_trade_ins' | 'inquiries'; entity: 'pickup' | 'trade-in' | 'inquiry' }
const PICKUP: Kind = { table: 'crm_pickups', entity: 'pickup' };
const TRADE_IN: Kind = { table: 'crm_trade_ins', entity: 'trade-in' };
const INQUIRY: Kind = { table: 'inquiries', entity: 'inquiry' };

const iso = (value: unknown): string => new Date(value as string | Date).toISOString();
const text = (value: unknown): string | null => (value == null ? null : String(value));

/** Column names come from the mappers below, never from a request. */
async function insertRow(db: Queryable, kind: Kind, row: Row, by: string): Promise<string> {
  const values = { ...row, created_by: by, updated_by: by };
  const columns = Object.keys(values);
  const result = await db.query(
    `INSERT INTO ${kind.table} (${columns.join(', ')}) VALUES (${columns.map((_, index) => `$${index + 1}`).join(', ')}) RETURNING id`, Object.values(values),
  );
  const id = String(result.rows[0].id);
  await addAudit(db, kind.entity, id, 'create', row, by);
  return id;
}

/** Saves the columns that changed, with their history. False when there is no such row. Run it in a transaction. */
async function updateRow(db: Queryable, kind: Kind, id: string, next: (before: Row) => Row, by: string): Promise<boolean> {
  const before = (await db.query(`SELECT to_jsonb(t) AS row FROM ${kind.table} t WHERE id = $1 FOR UPDATE`, [id])).rows[0]?.row as Row | undefined;
  if (!before) return false;
  const changed = Object.entries(next(before)).filter(([column, value]) => (before[column] ?? null) !== value);
  if (changed.length === 0) return true;
  await db.query(
    `UPDATE ${kind.table} SET ${changed.map(([column], index) => `${column} = $${index + 3}`).join(', ')}, updated_by = $2, updated_at = now() WHERE id = $1`,
    [id, by, ...changed.map(([, value]) => value)],
  );
  await addAudit(db, kind.entity, id, 'update', Object.fromEntries(changed.map(([column, value]) => [column, { from: before[column] ?? null, to: value }])), by);
  return true;
}

const person = (input: Person): Row => ({ contact_id: input.contactId, person_name: input.contactId ? null : input.personName });

const pickupRow = (input: PickupInput): Row => ({
  ...person(input), phone: input.phone, address: input.address, day: input.day, time_window: input.window, items: input.items, crew: input.crew, notes: input.notes,
});

const FINISHED_PICKUP = ['done', 'cancelled'];

const SELECT_PICKUPS = `
  SELECT p.*, to_char(p.day, 'YYYY-MM-DD') AS day_text, coalesce(c.name, p.person_name, c.email) AS contact_name, coalesce(p.phone, c.best_phone) AS contact_phone
  FROM crm_pickups p LEFT JOIN contacts c ON c.id = p.contact_id`;

const mapPickup = (row: Row) => ({
  id: String(row.id), contactId: text(row.contact_id), contactName: text(row.contact_name), contactPhone: text(row.contact_phone), phone: text(row.phone),
  address: String(row.address), day: text(row.day_text), window: text(row.time_window), items: String(row.items), crew: text(row.crew),
  status: String(row.status), notes: text(row.notes), createdAt: iso(row.created_at),
});

/** Everything still to do, then the 300 finished last. */
export async function listPickups(db: Queryable) {
  const live = await db.query(`${SELECT_PICKUPS} WHERE p.status IN ('requested', 'scheduled') ORDER BY p.day NULLS FIRST, p.created_at`);
  const finished = await db.query(`${SELECT_PICKUPS} WHERE p.status IN ('done', 'cancelled') ORDER BY p.updated_at DESC, p.id LIMIT 300`);
  return [...live.rows, ...finished.rows].map(mapPickup);
}

export async function getPickup(db: Queryable, id: string) {
  const row = (await db.query(`${SELECT_PICKUPS} WHERE p.id = $1`, [id])).rows[0];
  return row ? mapPickup(row) : null;
}

export const createPickup = (db: Queryable, input: PickupInput, by: string): Promise<string> =>
  insertRow(db, PICKUP, { ...pickupRow(input), status: input.day ? 'scheduled' : 'requested' }, by);

/** A pickup with a day is scheduled and one without needs a day, until it is marked done or cancelled. */
export const updatePickup = (db: Queryable, id: string, { details, status }: PickupChanges, by: string): Promise<boolean> =>
  updateRow(db, PICKUP, id, (before) => {
    const row = details ? pickupRow(details) : {};
    const finished = status === 'done' || status === 'cancelled' ? status
      : !status && FINISHED_PICKUP.includes(String(before.status)) ? String(before.status) : null;
    return { ...row, status: finished ?? ((details ? details.day : before.day) ? 'scheduled' : 'requested') };
  }, by);

const tradeInRow = (input: TradeInInput): Row => ({
  ...person(input), trading_in: input.tradingIn, toward: input.toward, offer_cents: input.offerCents, stage: input.stage, owner: input.owner, notes: input.notes,
});

const SELECT_TRADE_INS = `
  SELECT t.*, coalesce(c.name, t.person_name) AS contact_name, c.email AS contact_email
  FROM crm_trade_ins t LEFT JOIN contacts c ON c.id = t.contact_id`;

const mapTradeIn = (row: Row) => ({
  id: String(row.id), contactId: text(row.contact_id), contactName: text(row.contact_name), contactEmail: text(row.contact_email),
  tradingIn: String(row.trading_in), toward: text(row.toward), offerCents: row.offer_cents == null ? null : Number(row.offer_cents),
  stage: String(row.stage), owner: text(row.owner), notes: text(row.notes), createdAt: iso(row.created_at), stageChangedAt: iso(row.stage_changed_at),
});

export async function listTradeIns(db: Queryable) {
  return (await db.query(`${SELECT_TRADE_INS} ORDER BY (t.stage IN ('accepted', 'declined')), t.stage_changed_at DESC, t.id LIMIT 1000`)).rows.map(mapTradeIn);
}

export async function getTradeIn(db: Queryable, id: string) {
  const row = (await db.query(`${SELECT_TRADE_INS} WHERE t.id = $1`, [id])).rows[0];
  return row ? mapTradeIn(row) : null;
}

export const createTradeIn = (db: Queryable, input: TradeInInput, by: string): Promise<string> => insertRow(db, TRADE_IN, tradeInRow(input), by);

export const updateTradeIn = (db: Queryable, id: string, input: TradeInInput, by: string): Promise<boolean> =>
  updateRow(db, TRADE_IN, id, (before) => ({
    ...tradeInRow(input), ...(before.stage === input.stage ? {} : { stage_changed_at: new Date().toISOString() }),
  }), by);

const SELECT_INQUIRIES = `
  SELECT q.*, c.name AS contact_name, coalesce(q.from_email, c.email) AS sender_email, coalesce(q.from_phone, c.best_phone) AS sender_phone,
    nullif(btrim(concat_ws(' ', i.make, i.model)), '') AS item_label,
    (SELECT d.id FROM crm_deals d WHERE d.inquiry_id = q.id AND d.archived_at IS NULL ORDER BY d.created_at DESC, d.id LIMIT 1) AS deal_id
  FROM inquiries q LEFT JOIN contacts c ON c.id = q.contact_id LEFT JOIN items i ON i.id = q.item_id`;

const mapInquiry = (row: Row) => ({
  id: String(row.id), channel: String(row.channel), status: String(row.status), subject: text(row.subject), message: text(row.message),
  contactId: text(row.contact_id), contactName: text(row.contact_name), fromName: text(row.from_name), fromEmail: text(row.sender_email), fromPhone: text(row.sender_phone),
  itemLabel: text(row.item_label), dealId: text(row.deal_id), owner: text(row.owner_email), receivedAt: iso(row.received_at), resolvedAt: row.resolved_at ? iso(row.resolved_at) : null,
});

/** Every open question, then the 500 newest of the rest. */
export async function listInquiries(db: Queryable) {
  const open = await db.query(`${SELECT_INQUIRIES} WHERE q.status = 'open' ORDER BY q.received_at, q.id`);
  const rest = await db.query(`${SELECT_INQUIRIES} WHERE q.status <> 'open' ORDER BY q.received_at DESC, q.id LIMIT 500`);
  return [...open.rows, ...rest.rows].map(mapInquiry);
}

export async function getInquiry(db: Queryable, id: string) {
  const row = (await db.query(`${SELECT_INQUIRIES} WHERE q.id = $1`, [id])).rows[0];
  return row ? mapInquiry(row) : null;
}

/** Linked to the contact with that email, when there is one. */
export async function createInquiry(db: Queryable, input: InquiryInput, by: string): Promise<string> {
  const contact = input.fromEmail ? (await db.query(`SELECT ${contactForEmail('$1')} AS id`, [input.fromEmail])).rows[0] : undefined;
  return insertRow(db, INQUIRY, {
    channel: input.channel, contact_id: text(contact?.id), from_name: input.fromName, from_email: input.fromEmail, from_phone: input.fromPhone,
    subject: input.subject, message: input.message,
  }, by);
}

export const updateInquiry = (db: Queryable, id: string, { status, owner }: InquiryChanges, by: string): Promise<boolean> =>
  updateRow(db, INQUIRY, id, (before) => ({
    ...(status === undefined || before.status === status ? {} : { status, resolved_at: status === 'open' ? null : new Date().toISOString() }),
    ...(owner === undefined ? {} : { owner_email: owner }),
  }), by);

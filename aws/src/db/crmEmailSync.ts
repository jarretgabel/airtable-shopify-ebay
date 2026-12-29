import type { Queryable } from './sellersSummary.js';

/** Saving mail read from a mailbox (#62). Saving the same message twice changes nothing. */

export interface MailAddress { name: string | null; address: string }
export interface IncomingEmail {
  externalId: string; threadExternalId: string; subject: string | null; snippet: string | null;
  from: MailAddress | null; replyTo: MailAddress | null; to: MailAddress[]; cc: MailAddress[];
  /** True when the mailbox itself sent it. */
  sent: boolean; unread: boolean; sentAt: string; body: string | null;
  attachments: Array<{ id: string; filename: string; sizeBytes: number | null }>;
}
export interface Mailbox { id: string; address: string; syncedThrough: string | null }

/** Shared by the public, so a matching domain says nothing about who someone works for. */
const PUBLIC_DOMAINS = new Set(['gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'live.com', 'yahoo.com', 'icloud.com', 'me.com', 'aol.com']);

const domainOf = (address: string): string => address.slice(address.lastIndexOf('@') + 1);

/** Says whether an address is one of ours: a mailbox we read, or a coworker at the same company domain. */
export function ownAddressCheck(mailboxes: string[]): (address: string) => boolean {
  const addresses = new Set(mailboxes.map((item) => item.toLowerCase()));
  const domains = new Set([...addresses].map(domainOf).filter((domain) => !PUBLIC_DOMAINS.has(domain)));
  return (address) => addresses.has(address.toLowerCase()) || domains.has(domainOf(address.toLowerCase()));
}

/** Which way a message went, and the customer on it. A contact form sends from its own address, so the reply-to address counts first. */
export function describeEmail(email: IncomingEmail, isOurs: (address: string) => boolean): { direction: 'in' | 'out'; person: MailAddress | null } {
  const outside = (items: Array<MailAddress | null>) => items.find((item): item is MailAddress => item !== null && !isOurs(item.address)) ?? null;
  const writer = outside([email.replyTo, email.from]);
  if (!email.sent && writer) return { direction: 'in', person: writer };
  return { direction: 'out', person: outside([...email.to, ...email.cc]) };
}

/** Adds a message to its conversation. False when it was already saved. Run it in a transaction. */
export async function saveEmail(db: Queryable, mailboxId: string, email: IncomingEmail, isOurs: (address: string) => boolean): Promise<boolean> {
  const { direction, person } = describeEmail(email, isOurs);
  const unread = direction === 'in' && email.unread;
  const thread = (await db.query(
    `INSERT INTO crm_email_threads (mailbox_id, external_id, subject, snippet, person_name, person_email, unread, last_message_at, last_direction)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     ON CONFLICT (mailbox_id, external_id) DO UPDATE SET external_id = excluded.external_id RETURNING id`,
    [mailboxId, email.threadExternalId, email.subject, email.snippet, person?.name ?? null, person?.address.toLowerCase() ?? null, unread, email.sentAt, direction],
  )).rows[0];
  const added = await db.query(
    `INSERT INTO crm_email_messages (thread_id, external_id, direction, from_name, from_address, to_addresses, cc_addresses, body, sent_at, attachments)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb) ON CONFLICT (thread_id, external_id) DO NOTHING RETURNING id`,
    [thread.id, email.externalId, direction, email.from?.name ?? null, email.from?.address ?? null, email.to.map((item) => item.address), email.cc.map((item) => item.address),
      email.body, email.sentAt, JSON.stringify(email.attachments)],
  );
  if (added.rows.length === 0) return false;
  // The newest message decides how the list reads. Nobody has seen a new one from a customer, so it brings an archived conversation back,
  // even if it was sent before the archiving and only read from the mailbox after.
  await db.query(
    `UPDATE crm_email_threads SET
       person_name = CASE WHEN person_email IS NULL OR ($2 = 'in' AND $3::text IS NOT NULL) THEN $4 ELSE person_name END,
       person_email = CASE WHEN person_email IS NULL OR ($2 = 'in' AND $3::text IS NOT NULL) THEN $3 ELSE person_email END,
       snippet = $5, unread = $6, last_message_at = $7, last_direction = $2,
       archived_at = CASE WHEN $2 = 'in' THEN NULL ELSE archived_at END,
       updated_at = now()
     WHERE id = $1 AND last_message_at <= $7::timestamptz`,
    [thread.id, direction, person?.address.toLowerCase() ?? null, person?.name ?? null, email.snippet, unread, email.sentAt],
  );
  return true;
}

export async function listMailboxesToSync(db: Queryable): Promise<{ toSync: Mailbox[]; addresses: string[] }> {
  const { rows } = await db.query(`SELECT id, address, status, synced_through FROM crm_mailboxes ORDER BY address`);
  return {
    addresses: rows.map((row) => String(row.address)),
    toSync: rows.filter((row) => row.status !== 'off')
      .map((row) => ({ id: String(row.id), address: String(row.address), syncedThrough: row.synced_through ? new Date(row.synced_through as string).toISOString() : null })),
  };
}

export async function savedMessageIds(db: Queryable, mailboxId: string, externalIds: string[]): Promise<Set<string>> {
  const { rows } = await db.query(
    `SELECT m.external_id FROM crm_email_messages m JOIN crm_email_threads t ON t.id = m.thread_id WHERE t.mailbox_id = $1 AND m.external_id = ANY ($2::text[])`, [mailboxId, externalIds],
  );
  return new Set(rows.map((row) => String(row.external_id)));
}

/** Records how far a run got. The mailbox was turned off mid-run? It stays off. */
export async function finishSync(db: Queryable, mailboxId: string, syncedThrough: string): Promise<void> {
  await db.query(
    `UPDATE crm_mailboxes SET status = 'connected', synced_through = greatest(synced_through, $2::timestamptz), last_synced_at = now(), last_error = NULL, updated_at = now()
     WHERE id = $1 AND status <> 'off'`, [mailboxId, syncedThrough],
  );
}

export async function failSync(db: Queryable, mailboxId: string, message: string): Promise<void> {
  await db.query(`UPDATE crm_mailboxes SET status = 'needs-attention', last_error = $2, updated_at = now() WHERE id = $1 AND status <> 'off'`, [mailboxId, message.slice(0, 500)]);
}

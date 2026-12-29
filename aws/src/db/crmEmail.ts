import { addAudit } from './crmHistory.js';
import { KEPT_CONTACT_ID, type Queryable } from './sellersSummary.js';

/** Email conversations (#62): what the Email, lead and deal pages read, and the team's own marks on a conversation. */

type Row = Record<string, unknown>;
export interface EmailThreadChanges { archived?: boolean; unread?: boolean; dealId?: string | null }

const LIVE_LIMIT = 2000;
const ARCHIVED_LIMIT = 300;

const iso = (value: unknown): string => new Date(value as string | Date).toISOString();
const text = (value: unknown): string | null => (value == null ? null : String(value));

export async function listMailboxes(db: Queryable) {
  const { rows } = await db.query(`SELECT id, address, label, status, last_synced_at FROM crm_mailboxes ORDER BY address`);
  return rows.map((row: Row) => ({
    id: String(row.id), address: String(row.address), label: text(row.label), status: String(row.status), lastSyncedAt: row.last_synced_at ? iso(row.last_synced_at) : null,
  }));
}

/** One contact per address: a main address wins over someone else's alternate one, and a merged contact's go to the kept one. */
const SELECT_THREADS = `
  WITH addresses AS (
    SELECT DISTINCT ON (address) address, k.id, k.name FROM (
      SELECT lower(email) AS address, ${KEPT_CONTACT_ID} AS kept_id, 0 AS rank FROM contacts WHERE email IS NOT NULL
      UNION ALL
      SELECT lower(a), ${KEPT_CONTACT_ID}, 1 FROM contacts, unnest(alternate_emails) AS a
    ) every_address JOIN contacts k ON k.id = kept_id ORDER BY address, rank, k.id
  )
  SELECT t.*, c.id AS contact_id, c.name AS contact_name, d.title AS deal_title, CASE WHEN d.id IS NULL THEN NULL ELSE t.deal_id END AS live_deal_id
  FROM crm_email_threads t
  LEFT JOIN addresses c ON c.address = t.person_email
  LEFT JOIN crm_deals d ON d.id = t.deal_id AND d.archived_at IS NULL`;

const mapThread = (row: Row) => ({
  id: String(row.id), mailboxId: String(row.mailbox_id), subject: text(row.subject), snippet: text(row.snippet),
  personName: text(row.contact_name) ?? text(row.person_name), personEmail: text(row.person_email), contactId: text(row.contact_id),
  dealId: text(row.live_deal_id), dealTitle: text(row.deal_title), unread: row.unread === true, lastMessageAt: iso(row.last_message_at),
  lastDirection: String(row.last_direction), archivedAt: row.archived_at ? iso(row.archived_at) : null,
});

/** The newest conversations, then the newest archived ones. */
export async function listEmailThreads(db: Queryable) {
  const live = await db.query(`${SELECT_THREADS} WHERE t.archived_at IS NULL ORDER BY t.last_message_at DESC, t.id LIMIT ${LIVE_LIMIT}`);
  const archived = await db.query(`${SELECT_THREADS} WHERE t.archived_at IS NOT NULL ORDER BY t.last_message_at DESC, t.id LIMIT ${ARCHIVED_LIMIT}`);
  return [...live.rows, ...archived.rows].map(mapThread);
}

export async function getEmailThread(db: Queryable, id: string) {
  const row = (await db.query(`${SELECT_THREADS} WHERE t.id = $1`, [id])).rows[0];
  return row ? mapThread(row) : null;
}

export async function listEmailMessages(db: Queryable, threadId: string) {
  const { rows } = await db.query(`SELECT * FROM crm_email_messages WHERE thread_id = $1 ORDER BY sent_at, id`, [threadId]);
  return rows.map((row: Row) => ({
    id: String(row.id), direction: String(row.direction), fromName: text(row.from_name), fromAddress: text(row.from_address),
    to: row.to_addresses as string[], cc: row.cc_addresses as string[], body: text(row.body), sentAt: iso(row.sent_at),
    attachments: row.attachments as Array<{ id: string; filename: string; sizeBytes: number | null }>,
  }));
}

/** Saves the marks that changed. Only a deal link is kept in the history. False when there is no such conversation. Run it in a transaction. */
export async function updateEmailThread(db: Queryable, id: string, changes: EmailThreadChanges, by: string): Promise<boolean> {
  const before = (await db.query(`SELECT deal_id FROM crm_email_threads WHERE id = $1 FOR UPDATE`, [id])).rows[0];
  if (!before) return false;
  const { archived, unread, dealId } = changes;
  await db.query(
    `UPDATE crm_email_threads SET
       archived_at = CASE WHEN $2::boolean IS NULL THEN archived_at WHEN $2 THEN coalesce(archived_at, now()) END,
       unread = coalesce($3::boolean, unread),
       deal_id = CASE WHEN $4::boolean THEN $5::uuid ELSE deal_id END,
       updated_by = $6, updated_at = now()
     WHERE id = $1`,
    [id, archived ?? null, unread ?? null, dealId !== undefined, dealId ?? null, by],
  );
  if (dealId !== undefined && dealId !== text(before.deal_id)) await addAudit(db, 'email-thread', id, 'update', { deal_id: { from: text(before.deal_id), to: dealId } }, by);
  return true;
}

import { failSync, finishSync, listMailboxesToSync, ownAddressCheck, savedMessageIds, saveEmail, type Mailbox } from '../../db/crmEmailSync.js';
import { getPostgresPool } from '../../db/pool.js';
import { openMailbox, parseGmailCredentials, type GmailReader } from '../../providers/gmail/reader.js';
import { readGmailMessage } from '../../providers/gmail/message.js';
import { logError } from '../../shared/logging.js';
import { getOptionalSecret } from '../../shared/secrets.js';
import { inTransaction } from './shared.js';

type Pool = ReturnType<typeof getPostgresPool>;
export interface MailRun { address: string; saved: number; complete: boolean }

/** How far back a new mailbox starts. Older history comes with the Zendesk import (#97). */
const FIRST_RUN_DAYS = 30;
const DAY_MS = 86_400_000;
/** Each run looks back a day further than it has to, for mail that turned up late. Saved messages are skipped. */
const OVERLAP_MS = DAY_MS;
const MAX_MESSAGES = 1000;
const MAX_RUN_MS = 4 * 60_000;

/** Saves what is new, oldest first, so a run that stops early carries on from there next time. */
export async function syncMailbox(pool: Pool, mailbox: Mailbox, reader: GmailReader, isOurs: (address: string) => boolean, now: () => number = Date.now): Promise<MailRun> {
  const startedAt = now();
  const from = mailbox.syncedThrough ? Date.parse(mailbox.syncedThrough) - OVERLAP_MS : startedAt - FIRST_RUN_DAYS * DAY_MS;
  const listed = await reader.listIds(Math.floor(from / 1000));
  const known = await savedMessageIds(pool, mailbox.id, listed);
  const todo = listed.filter((id) => !known.has(id)).reverse();
  let saved = 0;
  let done = 0;
  let reached: string | null = null;
  for (const id of todo.slice(0, MAX_MESSAGES)) {
    if (now() - startedAt > MAX_RUN_MS) break;
    const message = await reader.getMessage(id);
    const email = message && readGmailMessage(message);
    if (email) {
      if (await inTransaction(pool, (db) => saveEmail(db, mailbox.id, email, isOurs))) saved += 1;
      reached = email.sentAt;
    }
    done += 1;
  }
  const complete = done === todo.length;
  const through = complete ? new Date(startedAt).toISOString() : reached ?? new Date(from).toISOString();
  await finishSync(pool, mailbox.id, through);
  return { address: mailbox.address, saved, complete };
}

/**
 * Reads new mail from every connected mailbox. Switched off: it is not in template.yaml, so nothing runs it, and it does
 * nothing without Google sign-ins and a mailbox marked connected. Turning it on needs Adam's OK (#62).
 */
export async function handler(): Promise<{ runs: MailRun[]; failed: number } | { skipped: string }> {
  const credentials = parseGmailCredentials(getOptionalSecret('CRM_GMAIL_CREDENTIALS_JSON'));
  if (!getOptionalSecret('DATABASE_URL') || !credentials) return { skipped: 'not configured' };
  const pool = getPostgresPool();
  const { toSync, addresses } = await listMailboxesToSync(pool);
  const isOurs = ownAddressCheck(addresses);
  const runs: MailRun[] = [];
  let failed = 0;
  for (const mailbox of toSync) {
    try {
      runs.push(await syncMailbox(pool, mailbox, await openMailbox(credentials, mailbox.address), isOurs));
    } catch (error) {
      failed += 1;
      logError('Reading a mailbox failed', error);
      await failSync(pool, mailbox.id, error instanceof Error ? error.message : 'Unknown error');
    }
  }
  return { runs, failed };
}

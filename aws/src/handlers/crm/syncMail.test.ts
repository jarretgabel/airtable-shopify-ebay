import assert from 'node:assert/strict';
import path from 'node:path';
import test, { after, before, describe } from 'node:test';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { listEmailThreads } from '../../db/crmEmail.js';
import { listMailboxesToSync } from '../../db/crmEmailSync.js';
import { applyMigrations, loadMigrations } from '../../db/migrator.js';
import type { GmailMessage } from '../../providers/gmail/message.js';
import { handler, syncMailbox } from './syncMail.js';

// Needs a scratch Postgres: POSTGRES_TEST_URL=postgres://... npm test. Skipped otherwise.
const url = process.env.POSTGRES_TEST_URL;
const START = Date.parse('2026-12-28T12:00:00Z');

test('does nothing without a Google sign-in', async () => {
  delete process.env.CRM_GMAIL_CREDENTIALS_JSON;
  assert.deepEqual(await handler(), { skipped: 'not configured' });
});

if (url) {
  describe('reading a mailbox (scratch Postgres)', () => {
    const schema = `crm_mail_test_${process.pid}`;
    let pool: pg.Pool;
    const mail = (id: string, hour: number): GmailMessage => ({
      id, threadId: id, labelIds: ['INBOX'], internalDate: String(START - hour * 3_600_000), payload: { headers: [{ name: 'From', value: `${id}@x.com` }, { name: 'To', value: 'shop@ours.com' }] },
    });
    const inbox = new Map([mail('new', 1), mail('mid', 2), mail('old', 3)].map((item) => [item.id, item]));
    const after_: number[] = [];
    const reader = { listIds: async (seconds: number) => { after_.push(seconds); return ['new', 'gone', 'mid', 'old']; }, getMessage: async (id: string) => inbox.get(id) ?? null };
    const mailbox = async () => (await listMailboxesToSync(pool)).toSync[0];
    const run = async (now: () => number) => syncMailbox(pool, await mailbox(), reader, (address) => address.endsWith('@ours.com'), now);

    before(async () => {
      pool = new pg.Pool({ connectionString: url, options: `-c search_path=${schema}`, ssl: /@(localhost|127\.0\.0\.1)/.test(url) ? false : { rejectUnauthorized: false } });
      await pool.query(`CREATE SCHEMA ${schema}`);
      const client = await pool.connect();
      await applyMigrations(client, await loadMigrations(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../db/migrations')));
      client.release();
      await pool.query(`INSERT INTO crm_mailboxes (address, status) VALUES ('shop@ours.com', 'connected')`);
    });
    after(async () => { await pool.query(`DROP SCHEMA ${schema} CASCADE`); await pool.end(); });

    test('a run that is cut short carries on from the oldest mail it had not saved', async () => {
      // The clock passes the time limit after the first message.
      const ticks = [START, START, START + 300_000];
      const first = await run(() => ticks.shift() ?? START + 300_000);
      assert.deepEqual(first, { address: 'shop@ours.com', saved: 1, complete: false });
      assert.equal((await mailbox()).syncedThrough, new Date(START - 3 * 3_600_000).toISOString());

      assert.deepEqual(await run(() => START), { address: 'shop@ours.com', saved: 2, complete: true });
      assert.equal((await mailbox()).syncedThrough, new Date(START).toISOString());
      assert.deepEqual((await listEmailThreads(pool)).map((item) => item.personEmail), ['new@x.com', 'mid@x.com', 'old@x.com']);
      assert.deepEqual(after_, [START / 1000 - 30 * 86_400, START / 1000 - 3 * 3600 - 86_400]);
      assert.equal((await run(() => START)).saved, 0);
    });
  });
}

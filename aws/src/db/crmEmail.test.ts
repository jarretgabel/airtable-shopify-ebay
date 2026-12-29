import assert from 'node:assert/strict';
import path from 'node:path';
import test, { after, before, describe } from 'node:test';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { getEmailThread, listEmailMessages, listEmailThreads, listMailboxes, updateEmailThread } from './crmEmail.js';
import { failSync, finishSync, listMailboxesToSync, ownAddressCheck, savedMessageIds, saveEmail, type IncomingEmail } from './crmEmailSync.js';
import { applyMigrations, loadMigrations } from './migrator.js';

// Needs a scratch Postgres: POSTGRES_TEST_URL=postgres://... npm test. Skipped otherwise.
const url = process.env.POSTGRES_TEST_URL;
const BY = 'ed@x.com';
const NO_ID = '11111111-1111-4111-8111-111111111111';

if (url) {
  describe('CRM email (scratch Postgres)', () => {
    const schema = `crm_email_test_${process.pid}`;
    const isOurs = ownAddressCheck(['shop@ours.com']);
    let client: pg.Client;
    let mailboxId: string;
    const email = (id: string, thread: string, extra: Partial<IncomingEmail> = {}): IncomingEmail => ({
      externalId: id, threadExternalId: thread, subject: 'Speakers', snippet: `Snippet ${id}`, from: { name: 'Ann', address: 'Ann@x.com' }, replyTo: null,
      to: [{ name: null, address: 'shop@ours.com' }], cc: [], sent: false, unread: true, sentAt: '2026-12-20T10:00:00.000Z', body: `Body ${id}`, attachments: [], ...extra,
    });
    const reply = (id: string, thread: string, sentAt: string) =>
      email(id, thread, { from: { name: 'Shop', address: 'shop@ours.com' }, to: [{ name: 'Ann', address: 'ann@x.com' }], sent: true, unread: false, sentAt });
    const save = (item: IncomingEmail) => saveEmail(client, mailboxId, item, isOurs);
    const find = async (external: string) => {
      const id = (await client.query(`SELECT id FROM crm_email_threads WHERE external_id = $1`, [external])).rows[0].id as string;
      const thread = await getEmailThread(client, id);
      assert.ok(thread);
      return thread;
    };

    before(async () => {
      client = new pg.Client({ connectionString: url, ssl: /@(localhost|127\.0\.0\.1)/.test(url) ? false : { rejectUnauthorized: false } });
      await client.connect();
      await client.query(`CREATE SCHEMA ${schema}`);
      await client.query(`SET search_path TO ${schema}`);
      await applyMigrations(client, await loadMigrations(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../db/migrations')));
      mailboxId = (await client.query(`INSERT INTO crm_mailboxes (address, status) VALUES ('shop@ours.com', 'connected') RETURNING id`)).rows[0].id;
    });
    after(async () => { await client.query(`DROP SCHEMA ${schema} CASCADE`); await client.end(); });

    test('a conversation follows its newest message, and saving one twice changes nothing', async () => {
      assert.equal(await save(email('a1', 'a', { attachments: [{ id: 'f1', filename: 'amp.jpg', sizeBytes: 12 }] })), true);
      const first = await find('a');
      assert.deepEqual([first.lastDirection, first.unread, first.personEmail, first.personName], ['in', true, 'ann@x.com', 'Ann']);

      await save(reply('a2', 'a', '2026-12-21T10:00:00.000Z'));
      assert.equal(await save(email('a1', 'a')), false);
      // An older message found late joins the conversation without taking it over.
      await save(email('a0', 'a', { sentAt: '2026-12-19T10:00:00.000Z' }));
      const thread = await find('a');
      assert.deepEqual([thread.lastDirection, thread.unread, thread.snippet, thread.lastMessageAt, thread.personEmail], ['out', false, 'Snippet a2', '2026-12-21T10:00:00.000Z', 'ann@x.com']);

      const messages = await listEmailMessages(client, thread.id);
      assert.deepEqual(messages.map((item) => [item.body, item.direction]), [['Body a0', 'in'], ['Body a1', 'in'], ['Body a2', 'out']]);
      assert.deepEqual(messages[1].attachments, [{ id: 'f1', filename: 'amp.jpg', sizeBytes: 12 }]);
      assert.deepEqual([...await savedMessageIds(client, mailboxId, ['a1', 'nope'])], ['a1']);
    });

    test('a contact added later still matches, and a main address wins over an alternate one', async () => {
      assert.equal((await find('a')).contactId, null);
      await client.query(`INSERT INTO contacts (email, name, alternate_emails) VALUES ('other@x.com', 'Other', '{ann@x.com}')`);
      assert.equal((await find('a')).personName, 'Other');
      const ann = (await client.query(`INSERT INTO contacts (email, name) VALUES ('ANN@x.com', 'Ann Lee') RETURNING id`)).rows[0].id;
      assert.deepEqual([(await find('a')).contactId, (await find('a')).personName], [ann, 'Ann Lee']);
      assert.equal((await listEmailThreads(client)).length, 1);
    });

    test('archiving sticks until the customer writes again', async () => {
      const { id } = await find('a');
      await updateEmailThread(client, id, { archived: true }, BY);
      const { archivedAt } = await find('a');
      assert.ok(archivedAt);
      await updateEmailThread(client, id, { archived: true, unread: true }, BY);
      assert.deepEqual([(await find('a')).archivedAt, (await find('a')).unread], [archivedAt, true]);

      await save(reply('a3', 'a', '2026-12-22T10:00:00.000Z'));
      assert.ok((await find('a')).archivedAt);
      await save(email('a4', 'a', { sentAt: '2026-12-23T10:00:00.000Z' }));
      assert.deepEqual([(await find('a')).archivedAt, (await find('a')).unread], [null, true]);
      await updateEmailThread(client, id, { archived: true }, BY);
      await updateEmailThread(client, id, { archived: false }, BY);
      assert.equal((await find('a')).archivedAt, null);
    });

    test('a deal link keeps its history, and an archived deal no longer shows', async () => {
      const { id } = await find('a');
      const dealId = (await client.query(`INSERT INTO crm_deals (track, stage, title) VALUES ('buy', 'potential', 'Amp') RETURNING id`)).rows[0].id as string;
      await updateEmailThread(client, id, { dealId }, BY);
      await updateEmailThread(client, id, { dealId, unread: false }, BY);
      assert.deepEqual([(await find('a')).dealId, (await find('a')).dealTitle], [dealId, 'Amp']);
      const audit = (await client.query(`SELECT fields, by_email FROM crm_audit_log WHERE entity = 'email-thread'`)).rows;
      assert.deepEqual(audit, [{ fields: { deal_id: { from: null, to: dealId } }, by_email: BY }]);

      await client.query(`UPDATE crm_deals SET archived_at = now() WHERE id = $1`, [dealId]);
      assert.deepEqual([(await find('a')).dealId, (await find('a')).dealTitle], [null, null]);
      await updateEmailThread(client, id, { dealId: null }, BY);
      assert.equal(await updateEmailThread(client, NO_ID, { unread: true }, BY), false);
      assert.equal(await getEmailThread(client, NO_ID), null);
    });

    test('a failed run marks the mailbox, a good one clears it, and one turned off stays off', async () => {
      const state = async () => (await listMailboxes(client))[0];
      await failSync(client, mailboxId, 'Sign-in expired');
      assert.equal((await state()).status, 'needs-attention');
      await finishSync(client, mailboxId, '2026-12-22T00:00:00Z');
      await finishSync(client, mailboxId, '2026-12-21T00:00:00Z');
      assert.equal((await state()).status, 'connected');
      assert.ok((await state()).lastSyncedAt);
      assert.equal((await listMailboxesToSync(client)).toSync[0].syncedThrough, '2026-12-22T00:00:00.000Z');
      await client.query(`UPDATE crm_mailboxes SET status = 'off'`);
      await finishSync(client, mailboxId, '2026-12-23T00:00:00Z');
      assert.equal((await state()).status, 'off');
      assert.deepEqual(await listMailboxesToSync(client), { toSync: [], addresses: ['shop@ours.com'] });
    });
  });
} else {
  test('CRM email (skipped: POSTGRES_TEST_URL not set)', { skip: true }, () => undefined);
}

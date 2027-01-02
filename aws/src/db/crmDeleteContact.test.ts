import assert from 'node:assert/strict';
import path from 'node:path';
import test, { after, before, beforeEach, describe } from 'node:test';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { getContactDetail } from './crm.js';
import { createContact, setMailingList } from './crmContacts.js';
import { deleteContact } from './crmDeleteContact.js';
import { mergeContacts, undoMerge } from './crmMerges.js';
import { applyMigrations, loadMigrations } from './migrator.js';
import { normalizeListings } from './normalizeSync.js';

// Needs a scratch Postgres: POSTGRES_TEST_URL=postgres://... npm test. Skipped otherwise.
const url = process.env.POSTGRES_TEST_URL;
const BY = 'ed@x.com';
const NO_ID = '11111111-1111-4111-8111-111111111111';

if (url) {
  describe('deleting a contact (scratch Postgres)', () => {
    const schema = `crm_delete_contact_test_${process.pid}`;
    let client: pg.Client;
    const add = async (email: string | null = 'pat@x.com') => {
      const added = await createContact(client, { firstName: 'Pat', lastName: 'Lee', company: null, email, mobilePhone: '2125550142', officePhone: null, types: ['buyer'] }, null, BY);
      assert.ok('id' in added);
      return added.id;
    };
    const record = (recordId: string, fields: Record<string, unknown>) =>
      client.query(`INSERT INTO records (base_id, table_id, record_id, fields, source_created_at) VALUES ('b', 't', $1, $2, now())`, [recordId, JSON.stringify(fields)]);
    /** Refused for exactly this reason, and still there. */
    const keptFor = async (id: string, reason: string) => {
      assert.deepEqual(await deleteContact(client, id, BY), { status: 'in-use', reasons: [reason] });
      assert.ok(await getContactDetail(client, id));
    };

    before(async () => {
      client = new pg.Client({ connectionString: url, ssl: /@(localhost|127\.0\.0\.1)/.test(url) ? false : { rejectUnauthorized: false } });
      await client.connect();
      await client.query(`CREATE SCHEMA ${schema}`);
      await client.query(`SET search_path TO ${schema}`);
      await applyMigrations(client, await loadMigrations(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../db/migrations')));
    });
    beforeEach(() => client.query(`TRUNCATE records, items, contacts, crm_audit_log, crm_not_duplicates, crm_review_requests, crm_mailboxes, airtable_copy CASCADE`));
    after(async () => { await client.query(`DROP SCHEMA ${schema} CASCADE`); await client.end(); });

    test('deletes an unused contact and keeps what it said in the history', async () => {
      const [id, other] = [await add(), await add('sam@x.com')];
      await client.query(`INSERT INTO crm_not_duplicates (key_a, key_b, marked_by) VALUES (least($1, $2), greatest($1, $2), $3)`, [`c:${id}`, `c:${other}`, BY]);
      assert.deepEqual(await deleteContact(client, id, BY), { status: 'deleted' });
      assert.equal(await getContactDetail(client, id), null);
      assert.ok(await getContactDetail(client, other));
      assert.deepEqual((await client.query(`SELECT 1 FROM crm_not_duplicates`)).rows, []);
      const { rows } = await client.query(`SELECT op, fields ->> 'email' AS email, fields ->> 'mobile_phone' AS phone, by_email FROM crm_audit_log WHERE entity = 'contact' AND entity_id = $1 ORDER BY id DESC LIMIT 1`, [id]);
      assert.deepEqual(rows, [{ op: 'delete', email: 'pat@x.com', phone: '2125550142', by_email: BY }]);
      assert.deepEqual(await deleteContact(client, id, BY), { status: 'missing' });
      assert.deepEqual(await deleteContact(client, NO_ID, BY), { status: 'missing' });
      await add();
    });

    test('works for a contact with no email, whatever else is stored without one', async () => {
      await record('rec1', { 'Buyer Name': 'Sam', 'Buyer Email': '' });
      assert.deepEqual(await deleteContact(client, await add(null), BY), { status: 'deleted' });
    });

    test('keeps a seller, even when their only item is in the trash', async () => {
      await record('rec1', { 'Seller Email': 'ann@x.com', Make: 'Marantz' });
      await normalizeListings(client, 'b', 't');
      await client.query(`UPDATE items SET deleted_at = now()`);
      await keptFor(String((await client.query(`SELECT id FROM contacts`)).rows[0].id), 'items');
    });

    const linked: Array<[reason: string, insert: string]> = [
      ['notes or calls', `INSERT INTO interactions (contact_id, kind, summary) VALUES ($1, 'note', 'Hi')`],
      ['follow-ups', `INSERT INTO follow_ups (contact_id, due_at, status, completed_at) VALUES ($1, now(), 'done', now())`],
      ['Inbox questions', `INSERT INTO inquiries (contact_id, channel, message) VALUES ($1, 'phone', 'Hi')`],
      ['leads', `INSERT INTO crm_leads (contact_id) VALUES ($1)`],
      ['deals', `INSERT INTO crm_deals (contact_id, title, track, stage, close_reason) VALUES ($1, 'Amp', 'sell', 'lost', 'Price')`],
      ['want list entries', `INSERT INTO crm_wants (contact_id, brand, status) VALUES ($1, 'Marantz', 'closed')`],
      ['pickups', `INSERT INTO crm_pickups (contact_id, address, items, status) VALUES ($1, '1 Main St', 'Amp', 'cancelled')`],
      ['trade-ins', `INSERT INTO crm_trade_ins (contact_id, trading_in, stage) VALUES ($1, 'Amp', 'declined')`],
    ];
    for (const [reason, insert] of linked) {
      test(`keeps a contact with ${reason}`, async () => {
        const id = await add();
        await client.query(insert, [id]);
        await keptFor(id, reason);
      });
    }

    test('keeps a contact whose address has emails, orders or a review request', async () => {
      const id = await add();
      await client.query(`UPDATE contacts SET alternate_emails = '{Pat@Y.com}' WHERE id = $1`, [id]);
      await client.query(`WITH box AS (INSERT INTO crm_mailboxes (address) VALUES ('shop@x.com') RETURNING id)
        INSERT INTO crm_email_threads (mailbox_id, external_id, person_email, last_message_at, last_direction) SELECT id, 't1', 'pat@y.com', now(), 'in' FROM box`);
      await keptFor(id, 'emails');
      await record('rec1', { 'Buyer Email': ' PAT@x.com ' });
      await client.query(`INSERT INTO crm_review_requests (email) VALUES ('pat@x.com')`);
      assert.deepEqual(await deleteContact(client, id, BY), { status: 'in-use', reasons: ['emails', 'orders', 'a review request'] });
    });

    test('keeps someone who sent a quote request before the app', async () => {
      const [id, other] = [await add(), await add('sam@x.com')];
      const copy = (recordId: string, table: string, email: string) => client.query(
        `INSERT INTO airtable_copy (base_id, table_id, table_name, record_id, fields) VALUES ('b', $2, $2, $1, $3)`, [recordId, table, JSON.stringify({ Email: email })]);
      await copy('rec1', 'Quote Requests', ' Pat@X.com ');
      await copy('rec2', 'Mailing List', 'sam@x.com');
      await keptFor(id, 'older quote requests');
      const quoted = await add('lee@x.com');
      await copy('rec3', 'Quotes and Receipts', 'Lee@x.com');
      await keptFor(quoted, 'older quotes or receipts');
      assert.deepEqual(await deleteContact(client, other, BY), { status: 'deleted' });
    });

    test('keeps someone who left the mailing list', async () => {
      const id = await add();
      await setMailingList(client, id, false, BY);
      await keptFor(id, 'a mailing list opt-out');
    });

    test('keeps both sides of a merge, even one that was undone', async () => {
      const [kept, merged] = [await add(), await add('sam@x.com')];
      const result = await mergeContacts(client, kept, [merged], BY);
      assert.ok(result.status === 'merged');
      await keptFor(kept, 'a merge with another contact');
      await keptFor(merged, 'a merge with another contact');
      await undoMerge(client, result.mergeIds[0], BY);
      await keptFor(kept, 'a merge with another contact');
      await keptFor(merged, 'a merge with another contact');
    });

    test('knows every table that points at contacts', async () => {
      const { rows } = await client.query(
        `SELECT DISTINCT conrelid::regclass::text AS name FROM pg_constraint WHERE contype = 'f' AND confrelid = 'contacts'::regclass ORDER BY 1`);
      assert.deepEqual(rows.map((row) => row.name), ['contacts', 'crm_contact_merges', 'crm_deals', 'crm_leads', 'crm_pickups', 'crm_trade_ins',
        'crm_wants', 'follow_ups', 'inquiries', 'interactions', 'items'], 'add the new table to KEEPS');
    });
  });
}

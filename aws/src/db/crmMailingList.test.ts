import assert from 'node:assert/strict';
import path from 'node:path';
import test, { after, before, beforeEach, describe } from 'node:test';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { readAppContents } from './airtableInApp.js';
import { getContactDetail } from './crm.js';
import { createContact, setMailingList } from './crmContacts.js';
import { mergeContacts, undoMerge } from './crmMerges.js';
import { applyMigrations, loadMigrations } from './migrator.js';
import { readMirrorListings } from './normalizeApply.js';
import { findNormalizeDrift, normalizeListings } from './normalizeSync.js';
import { getSellerHistory } from './sellerHistory.js';
import { getSellersSummary } from './sellersSummary.js';

// Needs a scratch Postgres: POSTGRES_TEST_URL=postgres://... npm test. Skipped otherwise.
const url = process.env.POSTGRES_TEST_URL;
const BY = 'ed@x.com';
const NO_ID = '11111111-1111-4111-8111-111111111111';

if (url) {
  describe('leaving the mailing list (scratch Postgres)', () => {
    const schema = `crm_mailing_list_test_${process.pid}`;
    let client: pg.Client;
    const rows = async (sql: string, values: unknown[] = []) => (await client.query(sql, values)).rows;
    /** `days` from now, so a request can be older or newer than leaving the list. */
    const request = async (recordId: string, email: string, ticked: boolean, days: number, phone = '2125550100') => {
      await client.query(`INSERT INTO records (base_id, table_id, record_id, fields, source_created_at) VALUES ('b', 't', $1, $2, now() + $3 * interval '1 day')`,
        [recordId, JSON.stringify({ 'Seller Email': email, 'Seller Phone': phone, 'Mailing List Opt In': ticked, Make: 'Marantz' }), days]);
      await normalizeListings(client, 'b', 't');
      const drift = await findNormalizeDrift(client, await readMirrorListings(client, 'b', 't'));
      assert.deepEqual([drift.staleContacts, drift.recordIds], [0, []], 'the sync settles in one run');
    };
    const idOf = async (email: string) => String((await rows(`SELECT id FROM contacts WHERE email = $1`, [email]))[0].id);
    const isOn = async (id: string) => (await getContactDetail(client, id))?.contact.mailingListOptIn;
    const history = async (id: string) => (await rows(`SELECT fields -> 'mailing_list' AS change, by_email FROM crm_audit_log WHERE entity_id = $1 AND fields ? 'mailing_list' ORDER BY id`, [id]))
      .map((row) => [row.change.from, row.change.to, row.by_email]);

    before(async () => {
      client = new pg.Client({ connectionString: url, ssl: /@(localhost|127\.0\.0\.1)/.test(url) ? false : { rejectUnauthorized: false } });
      await client.connect();
      await client.query(`CREATE SCHEMA ${schema}`);
      await client.query(`SET search_path TO ${schema}`);
      await applyMigrations(client, await loadMigrations(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../db/migrations')));
    });
    beforeEach(() => client.query(`TRUNCATE records, items, contacts, crm_audit_log CASCADE`));
    after(async () => { await client.query(`DROP SCHEMA ${schema} CASCADE`); await client.end(); });

    test('they stay off until a newer request has the box ticked, and each change is in their history', async () => {
      await request('rec1', 'ann@x.com', true, -30);
      const id = await idOf('ann@x.com');
      assert.equal(await isOn(id), true);
      assert.equal(await setMailingList(client, id, false, BY), 'saved');
      assert.equal(await setMailingList(client, id, false, BY), 'saved');
      assert.equal(await isOn(id), false);
      assert.ok((await getContactDetail(client, id))?.contact.mailingListLeftAt);

      await request('rec2', 'ann@x.com', true, -20);
      await request('rec3', 'ann@x.com', false, 1);
      assert.equal(await isOn(id), false);
      assert.deepEqual([(await getSellersSummary(client, 10)).totals.mailingListOptIns, (await getSellerHistory(client, 'ann@x.com'))?.contact.mailingListOptIn], [0, false]);
      assert.ok((await readAppContents(client)).mailingList.has('ann@x.com'), 'an Airtable catch-up leaves them alone');

      await request('rec4', 'ann@x.com', true, 2);
      await request('rec5', 'ann@x.com', true, 3);
      await request('rec6', 'ann@x.com', false, 4);
      assert.equal(await isOn(id), true);
      assert.equal((await getContactDetail(client, id))?.contact.mailingListLeftAt, null);
      assert.deepEqual(await history(id), [[true, false, BY], [false, true, 'quote request']]);
    });

    test('staff can put them back, and the sync agrees', async () => {
      await request('rec1', 'ann@x.com', false, -30);
      const id = await idOf('ann@x.com');
      await setMailingList(client, id, false, BY);
      assert.deepEqual(await history(id), [[false, false, BY]], 'someone who never joined can ask to be left off');
      await setMailingList(client, id, true, BY);
      await request('rec2', 'ann@x.com', false, 1);
      assert.equal(await isOn(id), true);
      await setMailingList(client, id, false, BY);
      await request('rec3', 'ann@x.com', false, 2);
      assert.equal(await isOn(id), false);
    });

    test('leaving covers their other addresses, even when their main one changes', async () => {
      await request('rec1', 'pat@x.com', true, -30);
      await request('rec2', 'pat@y.com', true, -29);
      const [main] = await rows(`SELECT id FROM contacts WHERE 'pat@x.com' = ANY (alternate_emails)`);
      await setMailingList(client, main.id, false, BY);
      await request('rec3', 'pat@x.com', false, 1);
      await request('rec4', 'pat@x.com', false, 2);
      assert.deepEqual((await rows(`SELECT bool_or(mailing_list_opt_in) AS on_list FROM contacts`)), [{ on_list: false }]);
    });

    test('a merged person is off if either contact left, and undo restores both', async () => {
      await request('rec1', 'ann@x.com', true, -30);
      await request('rec2', 'ray.audio@y.com', true, -30, '6465550122');
      const [kept, merged] = [await idOf('ann@x.com'), await idOf('ray.audio@y.com')];
      await setMailingList(client, merged, false, BY);
      const result = await mergeContacts(client, kept, [merged], BY);
      assert.ok(result.status === 'merged');
      await normalizeListings(client, 'b', 't');
      assert.equal(await isOn(kept), false);
      await undoMerge(client, result.mergeIds[0], BY);
      await normalizeListings(client, 'b', 't');
      assert.deepEqual([await isOn(kept), await isOn(merged)], [true, false]);
    });

    test('a merged person who left comes back when either address ticks the box again', async () => {
      await request('rec1', 'ann@x.com', true, -30);
      await request('rec2', 'ray.audio@y.com', true, -30, '6465550122');
      const [kept, merged] = [await idOf('ann@x.com'), await idOf('ray.audio@y.com')];
      await setMailingList(client, kept, false, BY);
      await mergeContacts(client, kept, [merged], BY);
      await request('rec3', 'ray.audio@y.com', true, 1, '6465550122');
      assert.equal(await isOn(kept), true);
      assert.deepEqual(await history(kept), [[true, false, BY], [false, true, 'quote request']]);
      // An old link to the merged contact works too, and covers both addresses.
      await setMailingList(client, merged, false, BY);
      await normalizeListings(client, 'b', 't');
      assert.equal(await isOn(kept), false);
      assert.deepEqual(await rows(`SELECT bool_or(mailing_list_opt_in) AS on_list FROM contacts`), [{ on_list: false }]);
    });

    test('refuses a contact that is gone, or joining without an email', async () => {
      assert.equal(await setMailingList(client, NO_ID, false, BY), 'missing');
      const added = await createContact(client, { firstName: 'Pat', lastName: null, company: null, email: null, mobilePhone: '2125550142', officePhone: null, types: ['buyer'] }, null, BY);
      assert.ok('id' in added);
      assert.equal(await setMailingList(client, added.id, true, BY), 'no-email');
    });
  });
}

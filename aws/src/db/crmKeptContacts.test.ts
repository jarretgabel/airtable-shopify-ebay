import assert from 'node:assert/strict';
import path from 'node:path';
import test, { after, before, describe } from 'node:test';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { addFollowUp, addInteraction, getContactDetail, listContacts } from './crm.js';
import { createContact, updateContact, type ContactProfileInput } from './crmContacts.js';
import { createInquiry, createPickup, createTradeIn, getInquiry, getPickup, getTradeIn } from './crmDesk.js';
import { listEmailThreads } from './crmEmail.js';
import { addWant, listWants } from './crmWants.js';
import { applyMigrations, loadMigrations } from './migrator.js';
import { readMirrorListings } from './normalizeApply.js';
import { findNormalizeDrift, normalizeListings } from './normalizeSync.js';
import { getSellerHistory } from './sellerHistory.js';
import { getSellersSummary } from './sellersSummary.js';

// Needs a scratch Postgres: POSTGRES_TEST_URL=postgres://... npm test. Skipped otherwise.
const url = process.env.POSTGRES_TEST_URL;
const BY = 'ed@x.com';

if (url) {
  describe('a contact merged into another (scratch Postgres)', () => {
    const schema = `crm_kept_test_${process.pid}`;
    let client: pg.Client;
    let kept: string;
    let merged: string;
    const one = async (sql: string, values: unknown[] = []) => (await client.query(sql, values)).rows[0];
    const idFor = async (email: string) => String((await one(`SELECT id FROM contacts WHERE email = $1`, [email])).id);
    const sellerOf = async (recordId: string) => String((await one(`SELECT seller_contact_id AS id FROM items WHERE source_record_id = $1`, [recordId])).id);
    const intake = async (recordId: string, email: string, phone: string) => {
      await client.query(`INSERT INTO records (base_id, table_id, record_id, fields, source_created_at) VALUES ('b', 't', $1, $2, now())`,
        [recordId, JSON.stringify({ 'Seller Email': email, 'Seller Phone': phone, Make: 'Marantz' })]);
      await normalizeListings(client, 'b', 't');
    };
    const profile = (extra: Partial<ContactProfileInput> = {}): ContactProfileInput => ({
      firstName: 'Ann', lastName: 'Ray', company: null, email: null, mobilePhone: '2125550142', officePhone: null, types: [], ...extra,
    });

    before(async () => {
      client = new pg.Client({ connectionString: url, ssl: /@(localhost|127\.0\.0\.1)/.test(url) ? false : { rejectUnauthorized: false } });
      await client.connect();
      await client.query(`CREATE SCHEMA ${schema}`);
      await client.query(`SET search_path TO ${schema}`);
      await applyMigrations(client, await loadMigrations(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../db/migrations')));
      await intake('rec1', 'ann@x.com', '2125550100');
      await intake('rec2', 'ray.audio@y.com', '6465550122');
      kept = await idFor('ann@x.com');
      merged = await idFor('ray.audio@y.com');
      assert.notEqual(kept, merged);
      await client.query(`UPDATE contacts SET merged_into = $1 WHERE id = $2`, [kept, merged]);
    });
    after(async () => { await client.query(`DROP SCHEMA ${schema} CASCADE`); await client.end(); });

    test('the seller sync links their items to the kept contact and never brings the merged one back', async () => {
      await normalizeListings(client, 'b', 't');
      assert.deepEqual([await sellerOf('rec1'), await sellerOf('rec2')], [kept, kept]);
      await intake('rec3', 'Ray.Audio@y.com', '6465550199');
      assert.equal(await sellerOf('rec3'), kept);
      assert.deepEqual(await one(`SELECT count(*)::int AS contacts, count(merged_into)::int AS merged FROM contacts`), { contacts: 2, merged: 1 });
      const drift = await findNormalizeDrift(client, await readMirrorListings(client, 'b', 't'));
      assert.deepEqual([drift.recordIds, drift.staleContacts], [[], 0]);
    });

    test('lists and totals show one person, found by either set of details', async () => {
      for (const search of ['', 'ann@x', 'ray.audio', '6465550199']) {
        assert.deepEqual((await listContacts(client, search)).map((row) => [row.id, row.itemCount]), [[kept, 3]], search);
      }
      const summary = await getSellersSummary(client, 10);
      assert.deepEqual([summary.totals.contacts, summary.topSellers.map((row) => row.email)], [1, ['ann@x.com']]);
    });

    test('an old link and every email open the kept contact', async () => {
      const detail = await getContactDetail(client, merged);
      assert.deepEqual([detail?.contact.id, detail?.items.length], [kept, 3]);
      // The sync rewrites this list, so set it just before looking.
      await client.query(`UPDATE contacts SET alternate_emails = '{old@y.com}' WHERE id = $1`, [merged]);
      for (const email of ['ann@x.com', 'ray.audio@y.com', 'OLD@y.com']) {
        const history = await getSellerHistory(client, email);
        assert.deepEqual([history?.contact.email, history?.totals.items], ['ann@x.com', 3], email);
      }
    });

    test('questions and email conversations from the merged address belong to the kept contact', async () => {
      const inquiry = await createInquiry(client, { channel: 'email', fromName: null, fromEmail: 'ray.audio@y.com', fromPhone: null, subject: null, message: 'Hi' }, BY);
      assert.equal((await getInquiry(client, inquiry))?.contactId, kept);
      const mailbox = (await one(`INSERT INTO crm_mailboxes (address) VALUES ('shop@x.com') RETURNING id`)).id;
      await client.query(
        `INSERT INTO crm_email_threads (mailbox_id, external_id, person_email, last_message_at, last_direction) VALUES ($1, 't1', 'ray.audio@y.com', now(), 'in')`, [mailbox]);
      assert.deepEqual((await listEmailThreads(client)).map((thread) => thread.contactId), [kept]);
    });

    test('a page opened before the merge saves to the kept contact', async () => {
      const person = { contactId: merged, personName: null };
      assert.ok(await addInteraction(client, merged, 'note', 'Called back', BY));
      assert.ok(await addFollowUp(client, merged, '2027-01-05T15:00:00.000Z', 'Call', BY));
      const detail = await getContactDetail(client, kept);
      assert.deepEqual([detail?.interactions.length, detail?.followUps.length], [1, 1]);
      const pickup = await createPickup(client, { ...person, phone: null, address: '1 Main St', day: null, window: null, items: 'Amp', crew: null, notes: null }, BY);
      const tradeIn = await createTradeIn(client, { ...person, tradingIn: 'Amp', toward: null, offerCents: null, stage: 'requested', owner: null, notes: null }, BY);
      const want = await addWant(client, { ...person, email: null, phone: null, brand: 'Krell', model: null, category: null, maxPriceCents: null, notes: null }, BY);
      assert.deepEqual([(await getPickup(client, pickup))?.contactId, (await getTradeIn(client, tradeIn))?.contactId, (await listWants(client, want))[0].contactId], [kept, kept, kept]);
      const tables = ['interactions', 'inquiries', 'follow_ups', 'crm_leads', 'crm_deals', 'crm_wants', 'crm_pickups', 'crm_trade_ins'];
      const linked = await client.query(`SELECT table_name AS name FROM information_schema.columns WHERE table_schema = $1 AND column_name = 'contact_id'`, [schema]);
      // A new table with a contact_id needs the same trigger (migration 0042), and a place in LINKED (crmMerges.ts).
      assert.deepEqual(linked.rows.map((row) => row.name).sort(), [...tables].sort());
      const guarded = await client.query(`SELECT DISTINCT tgrelid::regclass::text AS name FROM pg_trigger WHERE tgfoid = 'use_kept_contact'::regproc`);
      assert.deepEqual(guarded.rows.map((row) => row.name).sort(), [...tables].sort());
    });

    test('the merged profile can no longer be edited, and its email is still taken', async () => {
      assert.equal((await updateContact(client, merged, profile({ email: 'ray.audio@y.com' }), BY)).status, 'missing');
      assert.equal((await createContact(client, profile({ email: 'ray.audio@y.com' }), null, BY)).status, 'email-taken');
      const question = await createInquiry(client, { channel: 'phone', fromName: 'Ray', fromEmail: null, fromPhone: null, subject: null, message: 'Hi' }, BY);
      assert.deepEqual(await createContact(client, profile({ email: 'ray.audio@y.com' }), question, BY), { status: 'linked', id: kept });
    });

    test('a contact cannot be merged into itself', async () => {
      await assert.rejects(client.query(`UPDATE contacts SET merged_into = id WHERE id = $1`, [kept]), /check constraint/);
    });
  });
}

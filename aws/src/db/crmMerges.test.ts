import assert from 'node:assert/strict';
import path from 'node:path';
import test, { after, before, beforeEach, describe } from 'node:test';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { addFollowUp, addInteraction, getContactDetail, listContacts } from './crm.js';
import { createContact, updateContact, type ContactProfileInput } from './crmContacts.js';
import { createInquiry, createPickup, createTradeIn } from './crmDesk.js';
import { listDuplicates, markDifferent } from './crmDuplicates.js';
import { mergeContacts, undoMerge } from './crmMerges.js';
import { addWant } from './crmWants.js';
import { applyMigrations, loadMigrations } from './migrator.js';
import { normalizeListings } from './normalizeSync.js';

// Needs a scratch Postgres: POSTGRES_TEST_URL=postgres://... npm test. Skipped otherwise.
const url = process.env.POSTGRES_TEST_URL;
const BY = 'ed@x.com';
const NO_ID = '11111111-1111-4111-8111-111111111111';
const LINKS = ['interactions', 'inquiries', 'follow_ups', 'crm_leads', 'crm_deals', 'crm_wants', 'crm_pickups', 'crm_trade_ins'];

if (url) {
  describe('merging contacts (scratch Postgres)', () => {
    const schema = `crm_merges_test_${process.pid}`;
    let client: pg.Client;
    const rows = async (sql: string, values: unknown[] = []) => (await client.query(sql, values)).rows;
    const profile = (extra: Partial<ContactProfileInput> = {}): ContactProfileInput => ({
      firstName: null, lastName: null, company: null, email: null, mobilePhone: null, officePhone: null, types: ['buyer'], ...extra,
    });
    const add = async (extra: Partial<ContactProfileInput>) => {
      const result = await createContact(client, profile(extra), null, BY);
      assert.ok('id' in result, result.status);
      return result.id;
    };
    const record = (id: string, fields: Record<string, unknown>) =>
      client.query(`INSERT INTO records (base_id, table_id, record_id, fields, source_created_at) VALUES ('b', 't', $1, $2, now())`, [id, JSON.stringify(fields)]);
    const seller = async (recordId: string, email: string, phone: string) => {
      await record(recordId, { 'Seller Email': email, 'Seller Phone': phone, Make: 'Marantz' });
      await normalizeListings(client, 'b', 't');
      return String((await rows(`SELECT id FROM contacts WHERE email = $1`, [email]))[0].id);
    };
    const merge = async (kept: string, ...merged: string[]) => {
      const result = await mergeContacts(client, kept, merged, BY);
      assert.ok(result.status === 'merged', result.status);
      return result.mergeIds;
    };
    /** Every link to a contact, and the contacts themselves without their timestamps. */
    const snapshot = async () => JSON.stringify([
      ...await Promise.all([...LINKS.map((table) => [table, 'contact_id']), ['items', 'seller_contact_id']].map(([table, column]) => rows(`SELECT '${table}' AS t, id, ${column} FROM ${table} ORDER BY id`))),
      await rows(`SELECT to_jsonb(c) - 'updated_at' AS c FROM contacts c ORDER BY id`),
    ]);
    const addOneOfEach = async (contactId: string) => {
      const person = { contactId, personName: null };
      await addInteraction(client, contactId, 'note', 'Hi', BY);
      await addFollowUp(client, contactId, '2027-01-05T15:00:00.000Z', 'Call', BY);
      await client.query(`UPDATE inquiries SET contact_id = $1 WHERE id = $2`, [contactId, await createInquiry(client, { channel: 'phone', fromName: 'P', fromEmail: null, fromPhone: null, subject: null, message: 'Hi' }, BY)]);
      await client.query(`INSERT INTO crm_leads (by_hand, title, person_name, phone, contact_id) VALUES (true, 'Amp', 'P', '2125550100', $1)`, [contactId]);
      await client.query(`INSERT INTO crm_deals (track, stage, title, contact_id) VALUES ('sell', 'new', 'Amp', $1)`, [contactId]);
      await addWant(client, { ...person, email: null, phone: null, brand: 'Krell', model: null, category: null, maxPriceCents: null, notes: null }, BY);
      await createPickup(client, { ...person, phone: null, address: '1 Main St', day: null, window: null, items: 'Amp', crew: null, notes: null }, BY);
      await createTradeIn(client, { ...person, tradingIn: 'Amp', toward: null, offerCents: null, stage: 'requested', owner: null, notes: null }, BY);
    };

    before(async () => {
      client = new pg.Client({ connectionString: url, ssl: /@(localhost|127\.0\.0\.1)/.test(url) ? false : { rejectUnauthorized: false } });
      await client.connect();
      await client.query(`CREATE SCHEMA ${schema}`);
      await client.query(`SET search_path TO ${schema}`);
      await applyMigrations(client, await loadMigrations(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../db/migrations')));
    });
    beforeEach(() => client.query(`TRUNCATE records, items, contacts, crm_not_duplicates CASCADE`));
    after(async () => { await client.query(`DROP SCHEMA ${schema} CASCADE`); await client.end(); });

    test('everything moves to the kept contact, and undo puts back exactly what moved', async () => {
      const kept = await seller('rec1', 'ann@x.com', '2125550100');
      const merged = await seller('rec2', 'ray.audio@y.com', '6465550122');
      await addOneOfEach(kept);
      await addOneOfEach(merged);
      const original = await snapshot();

      const [mergeId] = await merge(kept, merged);
      for (const table of LINKS) assert.deepEqual(await rows(`SELECT count(*)::int AS n, count(DISTINCT contact_id)::int AS people FROM ${table}`), [{ n: 2, people: 1 }], table);
      assert.deepEqual((await listContacts(client)).map((row) => [row.id, row.itemCount, row.openFollowUps, row.mergedEmails]), [[kept, 2, 2, ['ray.audio@y.com']]]);
      // The sync agrees with the merge, and with the undo.
      await normalizeListings(client, 'b', 't');
      assert.equal((await getContactDetail(client, kept))?.items.length, 2);
      assert.equal(await undoMerge(client, mergeId, BY), 'undone');
      assert.equal(await snapshot(), original);
      await normalizeListings(client, 'b', 't');
      assert.equal(await snapshot(), original);
      assert.equal(await undoMerge(client, mergeId, BY), 'missing');
    });

    test('the kept details win and only blanks are filled', async () => {
      const kept = await add({ firstName: 'Ann', lastName: 'Ray', email: 'ann@x.com', mobilePhone: '2125550142' });
      const merged = await add({ firstName: 'Annie', lastName: 'Roy', company: 'Ray Audio', mobilePhone: '9175550111', officePhone: '7185550133', types: ['vendor'] });
      const original = await snapshot();
      const [mergeId] = await merge(kept, merged);
      const detail = await getContactDetail(client, kept);
      assert.deepEqual([detail?.contact.name, detail?.contact.profile], ['Ann Ray', { firstName: 'Ann', lastName: 'Ray', company: 'Ray Audio', mobilePhone: '2125550142', officePhone: '7185550133', types: ['buyer', 'vendor'] }]);
      await undoMerge(client, mergeId, BY);
      assert.equal(await snapshot(), original);
    });

    test('a seller with no profile takes the name staff typed and keeps their own number', async () => {
      const kept = await seller('rec1', 'ann@x.com', '2125550100');
      const merged = await add({ firstName: 'Ann', lastName: 'Ray', mobilePhone: '9175550111' });
      const original = await snapshot();
      const [mergeId] = await merge(kept, merged);
      const contact = (await getContactDetail(client, kept))?.contact;
      assert.deepEqual([contact?.name, contact?.phone, contact?.profile?.firstName], ['Ann Ray', '2125550100', 'Ann']);
      await undoMerge(client, mergeId, BY);
      assert.equal(await snapshot(), original);
    });

    test('undo leaves what staff changed or added after the merge', async () => {
      const kept = await add({ firstName: 'Ann', lastName: 'Ray', email: 'ann@x.com' });
      const merged = await add({ firstName: 'Ann', lastName: 'Ray', company: 'Ray Audio', officePhone: '7185550133' });
      const [mergeId] = await merge(kept, merged);
      await updateContact(client, kept, profile({ firstName: 'Ann', lastName: 'Ray', email: 'ann@x.com', company: 'Ray Hi-Fi', officePhone: '7185550133' }), BY);
      await addInteraction(client, kept, 'note', 'After', BY);
      await undoMerge(client, mergeId, BY);
      const detail = await getContactDetail(client, kept);
      assert.deepEqual([detail?.contact.profile?.company, detail?.contact.profile?.officePhone, detail?.interactions.length], ['Ray Hi-Fi', null, 1]);
    });

    test('merges stack, and are undone newest first', async () => {
      const [a, b, c] = [await add({ firstName: 'A', email: 'a@x.com' }), await add({ firstName: 'B', email: 'b@x.com' }), await add({ firstName: 'C', email: 'c@x.com' })];
      await addInteraction(client, a, 'note', 'From A', BY);
      const original = await snapshot();
      const [first] = await merge(b, a);
      const [second] = await merge(c, b);
      assert.deepEqual((await rows(`SELECT DISTINCT merged_into FROM contacts WHERE merged_into IS NOT NULL`)).map((row) => row.merged_into), [c]);
      assert.equal((await getContactDetail(client, a))?.contact.id, c);
      assert.equal(await undoMerge(client, first, BY), 'merged-since');
      assert.equal(await undoMerge(client, second, BY), 'undone');
      assert.equal(await undoMerge(client, first, BY), 'undone');
      assert.equal(await snapshot(), original);
    });

    test('refuses a contact that is gone, already merged, or would hide the only email', async () => {
      const [a, b] = [await add({ firstName: 'A', email: 'a@x.com' }), await add({ firstName: 'B', mobilePhone: '2125550142' })];
      const before = await snapshot();
      assert.equal((await mergeContacts(client, a, [NO_ID], BY)).status, 'missing');
      assert.equal((await mergeContacts(client, b, [a], BY)).status, 'keep-one-with-email');
      assert.equal(await snapshot(), before);
      await merge(a, b);
      assert.equal((await mergeContacts(client, a, [b], BY)).status, 'already-merged');
    });

    test('finds duplicates across contacts and buyers until they are merged or marked as different', async () => {
      const [a, b] = [await add({ firstName: 'Pat', lastName: 'Lee', email: 'pat.lee@gmail.com' }), await add({ firstName: 'P', email: 'other@x.com', mobilePhone: '(212) 555-0100' })];
      await add({ firstName: 'Solo', lastName: 'One', email: 'solo@x.com' });
      const sale = { 'Sale Price': '100', 'Sold At': '2026-12-01' };
      await record('sale1', { ...sale, 'Buyer Name': 'Pat Lee', 'Buyer Email': 'PAT.LEE@gmail.com', 'Buyer Phone': '212-555-0100' });
      await record('sale2', { ...sale, 'Buyer Name': 'Pat Lee', 'Buyer Email': 'patlee+shop@gmail.com' });
      const found = await listDuplicates(client);
      assert.deepEqual([found.checked, found.found], [{ contacts: 3, buyers: 2 }, { likely: 1, possible: 0 }]);
      assert.equal(found.groups.length, 1);
      assert.deepEqual([found.groups[0].people.map((person) => person.key), found.groups[0].reasons], [[`c:${a}`, `c:${b}`, 'b:patlee+shop@gmail.com'], ['email', 'phone', 'name']]);
      assert.deepEqual([found.groups[0].people[0].boughtCount, found.groups[0].people[0].spent, found.groups[0].people[0].types], [1, 100, ['buyer']]);

      const [mergeId] = await merge(a, b);
      const merged = await listDuplicates(client);
      assert.deepEqual([merged.groups[0].people.length, merged.recentMerges.map((entry) => [entry.id, entry.keptName, entry.mergedName])], [2, [[mergeId, 'Pat Lee', 'P (other@x.com)']]]);
      await markDifferent(client, merged.groups[0].people.map((person) => person.key), BY);
      await markDifferent(client, merged.groups[0].people.map((person) => person.key).reverse(), BY);
      assert.deepEqual((await listDuplicates(client)).groups, []);
    });
  });
}

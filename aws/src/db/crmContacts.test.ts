import assert from 'node:assert/strict';
import path from 'node:path';
import test, { after, before, describe } from 'node:test';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { getContactDetail, listContacts } from './crm.js';
import { createContact, updateContact, type ContactProfileInput, type SaveContactResult } from './crmContacts.js';
import { createInquiry, getInquiry } from './crmDesk.js';
import { applyMigrations, loadMigrations } from './migrator.js';
import { normalizeListings } from './normalizeSync.js';
import { getSellersSummary } from './sellersSummary.js';

// Needs a scratch Postgres: POSTGRES_TEST_URL=postgres://... npm test. Skipped otherwise.
const url = process.env.POSTGRES_TEST_URL;
const BY = 'ed@x.com';
const NO_ID = '11111111-1111-4111-8111-111111111111';

if (url) {
  describe('contact profiles (scratch Postgres)', () => {
    const schema = `crm_contacts_test_${process.pid}`;
    let client: pg.Client;
    const profile = (extra: Partial<ContactProfileInput> = {}): ContactProfileInput => ({
      firstName: 'Pat', lastName: 'Lee', company: null, email: null, mobilePhone: '(212) 555-0142', officePhone: null, types: ['buyer'], ...extra,
    });
    const idOf = (result: SaveContactResult): string => { assert.ok('id' in result, result.status); return result.id; };
    const question = (fromEmail: string | null) => createInquiry(client, { channel: 'phone', fromName: 'Pat', fromEmail, fromPhone: null, subject: null, message: 'Hi' }, BY);
    const history = async (id: string) => (await client.query(`SELECT entity, op, fields, by_email FROM crm_audit_log WHERE entity_id = $1 ORDER BY id`, [id])).rows;
    const intake = async (recordId: string, fields: Record<string, unknown>) => {
      await client.query(
        `INSERT INTO records (base_id, table_id, record_id, fields, source_created_at) VALUES ('b', 't', $1, $2, now())
         ON CONFLICT (base_id, table_id, record_id) DO UPDATE SET fields = EXCLUDED.fields`, [recordId, JSON.stringify(fields)]);
      await normalizeListings(client, 'b', 't');
    };
    const sellerId = async (email: string) => String((await client.query(`SELECT id FROM contacts WHERE email = $1`, [email])).rows[0].id);

    before(async () => {
      client = new pg.Client({ connectionString: url, ssl: /@(localhost|127\.0\.0\.1)/.test(url) ? false : { rejectUnauthorized: false } });
      await client.connect();
      await client.query(`CREATE SCHEMA ${schema}`);
      await client.query(`SET search_path TO ${schema}`);
      await applyMigrations(client, await loadMigrations(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../db/migrations')));
    });
    after(async () => { await client.query(`DROP SCHEMA ${schema} CASCADE`); await client.end(); });

    test('adds someone with only a phone number, and finds them by it', async () => {
      const id = idOf(await createContact(client, profile(), null, BY));
      const contact = (await getContactDetail(client, id))?.contact;
      assert.deepEqual([contact?.name, contact?.email, contact?.phone], ['Pat Lee', null, '(212) 555-0142']);
      assert.deepEqual(contact?.profile, { firstName: 'Pat', lastName: 'Lee', company: null, mobilePhone: '(212) 555-0142', officePhone: null, types: ['buyer'] });
      assert.deepEqual((await listContacts(client, '555-0142')).map((row) => [row.id, row.email, row.types]), [[id, null, ['buyer']]]);
      assert.deepEqual((await getSellersSummary(client, 10)).topSellers, []);
      const [entry] = await history(id);
      assert.deepEqual([entry.entity, entry.op, entry.by_email], ['contact', 'create', BY]);
    });

    test('a company with no person is named after the company', async () => {
      const id = idOf(await createContact(client, profile({ firstName: null, lastName: null, company: 'Audio Co', types: ['vendor'], mobilePhone: null, officePhone: '2125550199' }), null, BY));
      const contact = (await getContactDetail(client, id))?.contact;
      assert.deepEqual([contact?.name, contact?.phone], ['Audio Co', '2125550199']);
    });

    test('an intake form never undoes what staff saved', async () => {
      await intake('rec1', { 'Seller Email': 'ann@x.com', 'Seller Phone': '2125550100', 'Seller Location': 'Queens', Make: 'Marantz' });
      const id = await sellerId('ann@x.com');
      assert.equal((await getContactDetail(client, id))?.contact.phone, '2125550100');
      idOf(await updateContact(client, id, profile({ firstName: 'Ann', lastName: 'Ray', email: 'ann@x.com', mobilePhone: '9175550111', types: ['seller'] }), BY));

      await intake('rec2', { 'Seller Email': 'ann@x.com', 'Seller Phone': '6465550122', 'Seller Location': 'Bronx', Make: 'Luxman' });
      const detail = await getContactDetail(client, id);
      assert.deepEqual([detail?.contact.name, detail?.contact.phone, detail?.contact.location, detail?.items.length], ['Ann Ray', '9175550111', 'Bronx', 2]);
      assert.deepEqual(detail?.contact.profile?.types, ['seller']);
    });

    test('someone staff added first keeps their profile when they send an intake form', async () => {
      const id = idOf(await createContact(client, profile({ email: 'new@x.com' }), null, BY));
      await intake('rec3', { 'Seller Email': 'New@x.com', 'Seller Phone': '6465550133', Make: 'Krell' });
      assert.equal(await sellerId('new@x.com'), id);
      const detail = await getContactDetail(client, id);
      assert.deepEqual([detail?.contact.name, detail?.contact.phone, detail?.items.length], ['Pat Lee', '(212) 555-0142', 1]);
    });

    test('an email can change unless sold items depend on it, and is never shared', async () => {
      const id = idOf(await createContact(client, profile({ email: 'one@x.com' }), null, BY));
      assert.equal((await updateContact(client, id, profile({ email: 'ann@x.com' }), BY)).status, 'email-taken');
      assert.equal((await createContact(client, profile({ email: 'one@x.com' }), null, BY)).status, 'email-taken');
      idOf(await updateContact(client, id, profile({ email: 'two@x.com' }), BY));
      assert.deepEqual((await history(id)).at(-1)?.fields, { email: { from: 'one@x.com', to: 'two@x.com' } });

      const seller = await sellerId('ann@x.com');
      assert.equal((await updateContact(client, seller, profile({ email: 'other@x.com' }), BY)).status, 'email-in-use');
      assert.equal((await updateContact(client, seller, profile(), BY)).status, 'email-in-use');
      assert.equal((await updateContact(client, NO_ID, profile(), BY)).status, 'missing');
    });

    test('saving the same profile again changes nothing', async () => {
      const id = idOf(await createContact(client, profile({ email: 'same@x.com' }), null, BY));
      idOf(await updateContact(client, id, profile({ email: 'same@x.com' }), BY));
      assert.equal((await history(id)).length, 1);
    });

    test('making a contact from a question links it, and their other questions', async () => {
      const [first, second, other] = [await question('q@x.com'), await question('q@x.com'), await question('z@x.com')];
      const id = idOf(await createContact(client, profile({ email: 'q@x.com' }), first, BY));
      assert.deepEqual([(await getInquiry(client, first))?.contactId, (await getInquiry(client, second))?.contactId, (await getInquiry(client, other))?.contactId], [id, id, null]);
      assert.equal((await createContact(client, profile(), first, BY)).status, 'question-linked');
      assert.equal((await createContact(client, profile(), NO_ID, BY)).status, 'question-missing');
    });

    test('a question from someone who is already a contact is linked without touching them', async () => {
      const inquiry = await question(null);
      const seller = await sellerId('ann@x.com');
      assert.deepEqual(await createContact(client, profile({ email: 'ann@x.com' }), inquiry, BY), { status: 'linked', id: seller });
      assert.equal((await getInquiry(client, inquiry))?.contactId, seller);
      assert.equal((await getContactDetail(client, seller))?.contact.name, 'Ann Ray');
    });
  });
}

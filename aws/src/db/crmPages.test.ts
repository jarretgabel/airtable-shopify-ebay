import assert from 'node:assert/strict';
import path from 'node:path';
import test, { after, before, describe } from 'node:test';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { addReply, listReplies, updateReply, type ReplyInput } from './crmReplies.js';
import { listReviewRequests, saveReviewRequest } from './crmReviewRequests.js';
import { addVendor, listVendors, updateVendor, vendorNameTaken, type VendorInput } from './crmVendors.js';
import { addWant, listWants, updateWant, type WantInput } from './crmWants.js';
import { applyMigrations, loadMigrations } from './migrator.js';

// Needs a scratch Postgres: POSTGRES_TEST_URL=postgres://... npm test. Skipped otherwise.
const url = process.env.POSTGRES_TEST_URL;
const BY = 'ed@x.com';
const NO_ID = '11111111-1111-4111-8111-111111111111';

if (url) {
  describe('CRM pages (scratch Postgres)', () => {
    const schema = `crm_pages_test_${process.pid}`;
    let client: pg.Client;
    const history = async (entity: string, id: string) => (await client.query(`SELECT op, fields, by_email FROM crm_audit_log WHERE entity = $1 AND entity_id = $2 ORDER BY id`, [entity, id])).rows;

    before(async () => {
      client = new pg.Client({ connectionString: url, ssl: /@(localhost|127\.0\.0\.1)/.test(url) ? false : { rejectUnauthorized: false } });
      await client.connect();
      await client.query(`CREATE SCHEMA ${schema}`);
      await client.query(`SET search_path TO ${schema}`);
      await applyMigrations(client, await loadMigrations(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../db/migrations')));
    });
    after(async () => {
      await client.query(`DROP SCHEMA ${schema} CASCADE`);
      await client.end();
    });

    test('0035 can be applied before an earlier number', async () => {
      const other = `${schema}_order`;
      await client.query(`CREATE SCHEMA ${other}`);
      await client.query(`SET search_path TO ${other}`);
      try {
        const all = await loadMigrations(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../db/migrations'));
        const late = { version: '0033', name: 'late', sql: 'CREATE TABLE late (id int)', checksum: 'x' };
        // Later ones may build on 0033, so they can't go first.
        const rest = all.filter((migration) => migration.version !== '0033' && migration.version <= '0035');
        await applyMigrations(client, rest);
        assert.deepEqual((await applyMigrations(client, [...rest, late])).applied, ['0033']);
      } finally {
        await client.query(`SET search_path TO ${schema}`);
        await client.query(`DROP SCHEMA ${other} CASCADE`);
      }
    });

    test('an edited starter reply keeps one row, and removing it is remembered', async () => {
      const input: ReplyInput = { title: 'Do you ship?', category: 'shipping', subject: 'Re', body: 'Yes', removed: false };
      const id = await addReply(client, input, 'shipping', BY);
      assert.equal(await addReply(client, { ...input, body: 'Yes, we do' }, 'shipping', 'adam@x.com'), id);
      const own = await addReply(client, { ...input, title: 'Hours' }, null, BY);
      assert.equal(await updateReply(client, id, { ...input, removed: true }, BY), true);
      assert.deepEqual((await listReplies(client)).map((reply) => [reply.id, reply.starterKey, reply.removed]), [[id, 'shipping', true], [own, null, false]]);
      assert.equal(await updateReply(client, NO_ID, input, BY), false);
      const [created, edited] = await history('reply', id);
      assert.equal(created.op, 'create');
      assert.deepEqual([edited.fields, edited.by_email], [{ body: { from: 'Yes', to: 'Yes, we do' } }, 'adam@x.com']);
    });

    test('a want reads its details from the contact, or keeps what was typed', async () => {
      const contactId = String((await client.query(`INSERT INTO contacts (email, name, phone) VALUES ('ann@x.com', 'Ann', '2125550100') RETURNING id`)).rows[0].id);
      const base: WantInput = { contactId, personName: null, email: null, phone: null, brand: 'McIntosh', model: 'MC275', category: null, maxPriceCents: 450000, notes: null };
      const id = await addWant(client, base, BY);
      const typed = await addWant(client, { ...base, contactId: null, personName: 'Bob', phone: '555' }, BY);
      const [ann, bob] = await listWants(client);
      assert.deepEqual([ann.id, ann.contactName, ann.contactEmail, ann.contactPhone, ann.maxPriceCents, ann.status], [id, 'Ann', 'ann@x.com', '2125550100', 450000, 'open']);
      assert.deepEqual([bob.id, bob.contactId, bob.contactName, bob.contactEmail, bob.contactPhone], [typed, null, 'Bob', null, '555']);

      await updateWant(client, id, { status: 'told' }, BY);
      await updateWant(client, id, { status: 'told' }, BY);
      await updateWant(client, id, { details: { ...base, notes: 'Silver' } }, BY);
      const [saved] = await listWants(client, id);
      assert.deepEqual([saved.status, saved.notes], ['told', 'Silver']);
      assert.deepEqual((await history('want', id)).map((entry) => entry.op), ['create', 'update', 'update']);
      assert.equal(await updateWant(client, NO_ID, { status: 'told' }, BY), false);
      await assert.rejects(addWant(client, { ...base, contactId: null, personName: 'Nobody' }, BY), /check constraint/);
    });

    test('a buyer is asked once, and a mistake can be taken back', async () => {
      const row = { email: 'ann@x.com', personName: 'Ann', item: 'MC275', asked: true };
      await saveReviewRequest(client, { ...row, email: 'never@x.com', asked: false }, BY);
      await saveReviewRequest(client, row, BY);
      await saveReviewRequest(client, row, BY);
      assert.deepEqual((await listReviewRequests(client)).map((entry) => [entry.email, entry.askedBy]), [['ann@x.com', BY]]);
      await saveReviewRequest(client, { email: 'ann@x.com', personName: null, item: null, asked: false }, BY);
      assert.deepEqual(await listReviewRequests(client), []);
      assert.equal((await client.query(`SELECT item FROM crm_review_requests`)).rows[0].item, 'MC275');
    });

    test('vendors save their brands, and a name is only used once', async () => {
      const input: VendorInput = { name: 'Sound Co', kind: 'distributor', website: null, accountNumber: null, terms: 'Net 30', contactName: null, contactEmail: null, contactPhone: null, brands: ['Rotel', 'McIntosh'], notes: null };
      const id = await addVendor(client, input, BY);
      assert.equal(await vendorNameTaken(client, 'SOUND CO', null), true);
      assert.equal(await vendorNameTaken(client, 'Sound Co', id), false);
      await updateVendor(client, id, input, BY);
      await updateVendor(client, id, { ...input, brands: ['Rotel'] }, BY);
      assert.deepEqual((await listVendors(client, id))[0].brands, ['Rotel']);
      assert.deepEqual((await history('vendor', id)).map((entry) => entry.fields).at(-1), { brands: { from: ['Rotel', 'McIntosh'], to: ['Rotel'] } });
      assert.equal((await history('vendor', id)).length, 2);
      assert.equal(await updateVendor(client, NO_ID, input, BY), false);
    });
  });
}

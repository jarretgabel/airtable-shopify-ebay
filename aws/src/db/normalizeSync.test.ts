import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test, { after, before, beforeEach, describe } from 'node:test';
import pg from 'pg';
import { applyMigrations, loadMigrations } from './migrator.js';
import { readMirrorListings } from './normalizeApply.js';
import { findNormalizeDrift, normalizeListings } from './normalizeSync.js';
import { getReportsSummary } from './reports.js';
import { createPostgresFirstListingStore } from '../store/postgresFirstListingStore.js';
import type { ListingStore } from '../store/listingStore.js';

// Needs a scratch Postgres: POSTGRES_TEST_URL=postgres://... npm test. Skipped otherwise.
const url = process.env.POSTGRES_TEST_URL;

const seed: Array<[string, Record<string, unknown>]> = [
  ['rec1', { 'Seller Email': 'a@x.com', 'Seller Phone': '111', Make: 'Marantz', Cost: 99.5, 'Arrival Date': '2026-05-01',
    'Workflow Status': 'Testing In Progress', 'eBay Listing ID': '1', 'Accepted At': '2026-05-03T14:00:00.000Z',
    'Component Type': ['Receiver'], Images: [{ id: 'att1' }] }],
  ['rec2', { 'Seller Email': 'A@x.com', 'Seller Phone': '222', Make: 'Luxman', 'Shopify REST Product ID': '9', 'Shopify Price': 10 }],
  ['rec3', { Make: 'NoEmail' }],
];
const FIELDS = ['SKU', 'Make', 'Cost', 'Workflow Status', 'Seller Email', 'Seller Phone', 'Testing Signed At', 'Testing Signed By'];

if (url) {
  describe('normalized tables stay in step with records (scratch Postgres)', () => {
    const schema = `norm_test_${process.pid}`;
    const ssl = /@(localhost|127\.0\.0\.1)/.test(url) ? false : { rejectUnauthorized: false };
    let pool: pg.Pool;
    let client: pg.PoolClient;
    let store: ListingStore;

    before(async () => {
      const admin = new pg.Client({ connectionString: url, ssl });
      await admin.connect();
      await admin.query(`CREATE SCHEMA ${schema}`);
      await admin.end();
      pool = new pg.Pool({ connectionString: url, ssl, max: 4, options: `-c search_path=${schema}` });
      client = await pool.connect();
      await applyMigrations(client, await loadMigrations(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../db/migrations')));
      for (const name of FIELDS) {
        await client.query(`INSERT INTO source_fields (base_id, table_id, field_id, name, type) VALUES ('b', 't', $1, $1, $2)`,
          [name, name === 'Cost' ? 'number' : 'singleLineText']);
      }
      store = createPostgresFirstListingStore({
        pool, resolveTable: () => ({ baseId: 'b', tableId: 't' }), reader: {} as ListingStore, isItemsTable: () => true,
      });
    });

    beforeEach(async () => {
      await client.query('TRUNCATE records, items, contacts, audit_log, workflow_status_events CASCADE');
      for (const [index, [id, fields]] of seed.entries()) {
        await client.query(`INSERT INTO records (base_id, table_id, record_id, fields, source_created_at) VALUES ('b', 't', $1, $2, $3)`,
          [id, JSON.stringify(fields), `2026-0${index + 1}-01T00:00:00.000Z`]);
      }
      await normalizeListings(client, 'b', 't');
    });

    after(async () => {
      await client.query(`DROP SCHEMA ${schema} CASCADE`);
      client.release();
      await pool.end();
    });

    const drift = async () => findNormalizeDrift(client, await readMirrorListings(client, 'b', 't'));
    const assertNoDrift = async () => assert.deepEqual(await drift(), {
      recordIds: [], missingItems: 0, changed: {}, statusChanges: {}, staleContacts: 0, itemsWithoutRecord: 0,
    });
    const one = async (sql: string, values?: unknown[]) => (await client.query(sql, values)).rows[0];

    test('the rebuild fills every table, and a second run changes nothing', async () => {
      const counts = await one(
        `SELECT (SELECT count(*) FROM contacts)::int AS contacts, (SELECT count(*) FROM items)::int AS items,
                (SELECT count(*) FROM listings)::int AS listings, (SELECT count(*) FROM item_status_history)::int AS history,
                (SELECT count(*) FROM item_images)::int AS images, (SELECT count(*) FROM items WHERE seller_contact_id IS NOT NULL)::int AS linked`,
      );
      assert.deepEqual(counts, { contacts: 1, items: 3, listings: 2, history: 1, images: 1, linked: 2 });
      assert.equal((await one(`SELECT phone FROM contacts WHERE email = 'a@x.com'`)).phone, '222');
      await assertNoDrift();
      assert.deepEqual(await normalizeListings(client, 'b', 't'), { records: 3, updatedItems: 0, updatedContacts: 0 });
    });

    test('a status change shows up in reports with no manual command', async () => {
      await store.updateRecord('used-gear-workflow', 'rec1', { 'Workflow Status': 'Shipped' }, { actor: { name: 'Sam' } });
      const { inventoryByStatus, shippedByBrand } = await getReportsSummary(client);
      assert.deepEqual(inventoryByStatus, [{ status: 'No status', count: 2 }, { status: 'Shipped', count: 1 }]);
      assert.deepEqual(shippedByBrand, [{ brand: 'Marantz', count: 1, totalCost: 99.5 }]);
      await assertNoDrift();
    });

    test('created and deleted records reach items', async () => {
      const made = await store.createRecord('used-gear-workflow', { Make: 'Sansui', 'Seller Email': 'new@x.com' });
      const plain = await store.createRecord('used-gear-workflow', { Make: 'Pioneer' });
      const item = await one('SELECT i.make, c.email FROM items i JOIN contacts c ON c.id = i.seller_contact_id WHERE source_record_id = $1', [made.id]);
      assert.deepEqual(item, { make: 'Sansui', email: 'new@x.com' });
      await assertNoDrift();
      await store.deleteRecord('used-gear-workflow', plain.id);
      assert.ok((await one('SELECT deleted_at FROM items WHERE source_record_id = $1', [plain.id])).deleted_at);
      await assertNoDrift();
    });

    test('a seller edit relinks other records that share the contact', async () => {
      const emailOf = async (id: string) =>
        (await one('SELECT c.email FROM items i JOIN contacts c ON c.id = i.seller_contact_id WHERE source_record_id = $1', [id])).email;
      // A shared phone and the same name before the @ join rec3 to the contact rec1 and rec2 already use.
      await store.updateRecord('used-gear-workflow', 'rec3', { 'Seller Email': 'a@y.com', 'Seller Phone': '212-555-0100' });
      assert.equal(await emailOf('rec3'), 'a@y.com');
      await store.updateRecord('used-gear-workflow', 'rec2', { 'Seller Phone': '2125550100' });
      assert.equal(await emailOf('rec3'), 'a@x.com');
      await assertNoDrift();
      // rec1 taking the other address splits them again, which moves rec3 although only rec1 was saved.
      await store.updateRecord('used-gear-workflow', 'rec1', { 'Seller Email': 'a@y.com' });
      assert.equal(await emailOf('rec3'), 'a@y.com');
      assert.equal(await emailOf('rec2'), 'a@x.com');
      await assertNoDrift();
    });

    test('direct SQL drift is reported, then repaired without touching other items', async () => {
      await client.query(`UPDATE records SET fields = fields || '{"Workflow Status":"Shipped","Cost":5}' WHERE record_id = 'rec1'`);
      await client.query(`INSERT INTO records (base_id, table_id, record_id, fields) VALUES ('b', 't', 'rec4', '{"Seller Email":"d@x.com"}')`);
      const found = await drift();
      assert.deepEqual(found, {
        recordIds: ['rec4', 'rec1'], missingItems: 1, changed: { cost: 1, workflow_status: 1 },
        statusChanges: { 'Testing In Progress -> Shipped': 1 }, staleContacts: 1, itemsWithoutRecord: 0,
      });
      const untouched = await one(`SELECT updated_at FROM items WHERE source_record_id = 'rec2'`);
      assert.deepEqual(await normalizeListings(client, 'b', 't'), { records: 4, updatedItems: 2, updatedContacts: 1 });
      assert.deepEqual(await one(`SELECT updated_at FROM items WHERE source_record_id = 'rec2'`), untouched);
      await assertNoDrift();
    });

    test('a failed refresh keeps the save, and the drift is reported and repairable', async () => {
      await client.query(`ALTER TABLE items ADD CONSTRAINT no_boom CHECK (make <> 'Boom')`);
      try {
        // The seller change is applied before the item write fails, so this also proves the whole refresh is undone.
        await store.updateRecord('used-gear-workflow', 'rec1', { Make: 'Boom', 'Seller Email': 'late@x.com' });
        const made = await store.createRecord('used-gear-workflow', { Make: 'Boom' });
        assert.equal((await one(`SELECT fields ->> 'Make' AS make FROM records WHERE record_id = 'rec1'`)).make, 'Boom');
        assert.equal((await one(`SELECT make FROM items WHERE source_record_id = 'rec1'`)).make, 'Marantz');
        assert.equal(await one(`SELECT 1 FROM contacts WHERE email = 'late@x.com'`), undefined);
        const found = await drift();
        assert.deepEqual([...found.recordIds].sort(), ['rec1', made.id].sort());
        assert.equal(found.missingItems, 1);
        assert.deepEqual(found.changed, { make: 1, seller_contact_id: 1 });
      } finally {
        await client.query('ALTER TABLE items DROP CONSTRAINT no_boom');
      }
      await normalizeListings(client, 'b', 't');
      await assertNoDrift();
    });

    test('a refresh stuck on a lock gives up and the save goes through', async () => {
      await client.query('BEGIN');
      await client.query(`SELECT 1 FROM items WHERE source_record_id = 'rec1' FOR UPDATE`);
      try {
        await store.updateRecord('used-gear-workflow', 'rec1', { Make: 'Luxman' });
      } finally {
        await client.query('ROLLBACK');
      }
      assert.deepEqual((await drift()).changed, { make: 1 });
    });

    test('simultaneous saves and rebuilds finish without deadlock or drift', async () => {
      const second = await pool.connect();
      try {
        for (let round = 0; round < 10; round += 1) {
          await client.query(`UPDATE records SET fields = fields || jsonb_build_object('Cost', $1::int) WHERE record_id IN ('rec1', 'rec2')`, [round]);
          await Promise.all([
            normalizeListings(second, 'b', 't'),
            store.updateRecord('used-gear-workflow', 'rec1', { 'Seller Email': `s${round}@x.com` }),
            store.updateRecord('used-gear-workflow', 'rec2', { 'Workflow Status': `S${round}` }),
          ]);
          // The rebuild fixes only what it saw drifted, and each save fixes its own record.
          await assertNoDrift();
        }
      } finally {
        second.release();
      }
    });
  });
} else {
  test('normalized tables (skipped: POSTGRES_TEST_URL not set)', { skip: true }, () => undefined);
}

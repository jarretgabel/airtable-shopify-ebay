import test from 'node:test';
import assert from 'node:assert/strict';
import type { Pool } from 'pg';
import { createPostgresFirstListingStore } from '../../../../../aws/src/store/postgresFirstListingStore.js';
import type { ListingStore } from '../../../../../aws/src/store/listingStore.js';

const AT = new Date('2026-12-27T15:00:00.000Z');

/** Fake pool: one record that already has an items row. `failOn` makes the first matching statement throw. */
function fakeStore(options: { isItemsTable?: () => boolean; failOn?: string } = {}) {
  const statements: Array<{ text: string; values: unknown[] }> = [];
  const fields = { 'Workflow Status': 'Testing In Progress', 'Seller Email': 'a@x.com', Make: 'Marantz' };
  const known = ['Workflow Status', 'Seller Email', 'Make'].map((name) => ({ name, type: 'singleLineText', options: null }));
  const client = {
    query: async (text: string, values: unknown[] = []) => {
      statements.push({ text, values });
      if (options.failOn && text.includes(options.failOn)) throw new Error('refresh failed');
      if (text.startsWith('SELECT fields')) return { rows: [{ fields, source_created_at: AT, synced_at: AT }] };
      if (text.startsWith('UPDATE records SET deleted_at')) return { rowCount: 1, rows: [{ fields, source_created_at: AT, synced_at: AT, deleted_at: AT }] };
      if (text.startsWith('UPDATE records')) return { rows: [{ fields: JSON.parse(String(values[3])), source_created_at: AT, synced_at: AT }] };
      if (text.startsWith('SELECT 1 FROM items')) return { rows: [{}] };
      if (text.startsWith('INSERT INTO items')) return { rows: [{ id: 'item-1', source_record_id: 'rec1' }] };
      return { rows: [] };
    },
    release: () => undefined,
  };
  const pool = { query: async () => ({ rows: known }), connect: async () => client } as unknown as Pool;
  const store = createPostgresFirstListingStore({
    pool, resolveTable: () => ({ baseId: 'app1', tableId: 'tbl1' }), reader: {} as ListingStore, isItemsTable: options.isItemsTable,
  });
  const indexOf = (part: string) => statements.findIndex((s) => s.text.includes(part));
  return { store, statements, indexOf };
}

test('a status save updates the items row before the save commits', async () => {
  const { store, statements, indexOf } = fakeStore({ isItemsTable: () => true });
  await store.updateRecord('used-gear-workflow', 'rec1', { 'Workflow Status': 'Shipped' });
  assert.ok(indexOf('INSERT INTO items') > indexOf('UPDATE records'));
  assert.ok(indexOf('INSERT INTO items') < indexOf('COMMIT'));
  assert.ok(statements[indexOf('INSERT INTO items')].values.includes('Shipped'));
});

test('only a seller change re-runs the contact merge; other saves leave the contact link alone', async () => {
  const plain = fakeStore({ isItemsTable: () => true });
  await plain.store.updateRecord('used-gear-workflow', 'rec1', { Make: 'Luxman' });
  assert.equal(plain.indexOf('FROM contacts'), -1);
  assert.doesNotMatch(plain.statements[plain.indexOf('INSERT INTO items')].text, /seller_contact_id = EXCLUDED/);

  const seller = fakeStore({ isItemsTable: () => true });
  await seller.store.updateRecord('used-gear-workflow', 'rec1', { 'Seller Email': 'b@x.com' });
  assert.ok(seller.indexOf('pg_advisory_xact_lock') < seller.indexOf('FROM contacts'));
  assert.match(seller.statements[seller.indexOf('INSERT INTO items')].text, /seller_contact_id = EXCLUDED/);
});

test('a delete marks the item deleted', async () => {
  const { store, statements, indexOf } = fakeStore({ isItemsTable: () => true });
  await store.deleteRecord('used-gear-workflow', 'rec1');
  assert.equal(statements[indexOf('INSERT INTO items')].values.at(-1), AT.toISOString());
});

test('a failed refresh rolls the save back', async () => {
  const { store, indexOf } = fakeStore({ isItemsTable: () => true, failOn: 'INSERT INTO items' });
  await assert.rejects(store.updateRecord('used-gear-workflow', 'rec1', { Make: 'Luxman' }), /refresh failed/);
  assert.equal(indexOf('COMMIT'), -1);
  assert.ok(indexOf('ROLLBACK') > 0);
});

test('saves to other tables never touch items', async () => {
  const { store, indexOf } = fakeStore({ isItemsTable: () => false });
  await store.updateRecord('users', 'rec1', { Make: 'Luxman' });
  assert.equal(indexOf('INSERT INTO items'), -1);
});

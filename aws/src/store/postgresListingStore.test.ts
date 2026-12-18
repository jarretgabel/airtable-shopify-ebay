import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { applyMigrations, loadMigrations } from '../db/migrator.js';
import { HttpError } from '../shared/errors.js';
import { summarizeConfiguredRecords } from '../providers/airtable/sources.js';
import { createPostgresListingStore } from './postgresListingStore.js';
import { createPostgresMirror } from './postgresMirror.js';
import { runListingStoreContract } from './listingStore.contract.js';
import type { ListingStore } from './listingStore.js';

// Needs a scratch Postgres: POSTGRES_TEST_URL=postgres://... npm test. Skipped otherwise.
const url = process.env.POSTGRES_TEST_URL;
const migrationsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../db/migrations');
const METADATA_FIELDS = [{ id: 'fldName', name: 'Name', type: 'singleLineText' }];

async function createHarness() {
  const useTls = !/@(localhost|127\.0\.0\.1)/.test(url!);
  const pool = new pg.Pool({ connectionString: url, ssl: useTls ? { rejectUnauthorized: false } : false, max: 2 });
  const client = await pool.connect();
  await applyMigrations(client, await loadMigrations(migrationsDir));
  client.release();

  const baseId = `appTEST${randomBytes(4).toString('hex')}`;
  const tableId = 'tblTEST';
  const store = createPostgresListingStore({ pool, resolveTable: () => ({ baseId, tableId }) });

  async function seed(records: Array<{ id: string; fields: Record<string, unknown> }>) {
    await pool.query('DELETE FROM records WHERE base_id = $1', [baseId]);
    for (const record of records) {
      await pool.query(
        'INSERT INTO records (base_id, table_id, record_id, fields, airtable_created_at) VALUES ($1, $2, $3, $4::jsonb, now())',
        [baseId, tableId, record.id, JSON.stringify(record.fields)],
      );
    }
  }

  for (const field of METADATA_FIELDS) {
    await pool.query(
      'INSERT INTO airtable_fields (base_id, table_id, field_id, name, type) VALUES ($1, $2, $3, $4, $5)',
      [baseId, tableId, field.id, field.name, field.type],
    );
  }

  return {
    pool,
    baseId,
    tableId,
    store,
    seed,
    allowedAttachmentFieldId: 'fldMXp0EaUHGglU8M',
    attachments: 'not-implemented' as const,
    metadataFields: METADATA_FIELDS,
    async cleanup() {
      await pool.query('DELETE FROM records WHERE base_id = $1', [baseId]);
      await pool.query('DELETE FROM airtable_fields WHERE base_id = $1', [baseId]);
      await pool.end();
    },
  };
}

if (!url) {
  test('postgresListingStore (skipped: POSTGRES_TEST_URL not set)', { skip: true }, () => undefined);
} else {
  runListingStoreContract('postgres', createHarness);

  async function withStore(fn: (store: ListingStore, seed: Awaited<ReturnType<typeof createHarness>>['seed']) => Promise<void>) {
    const harness = await createHarness();
    try {
      await fn(harness.store, harness.seed);
    } finally {
      await harness.cleanup();
    }
  }

  const listings = [
    { id: 'rec1', fields: { Title: 'McIntosh MC275', 'Workflow Status': 'Approved for Publish', Notes: 'tube amp' } },
    { id: 'rec2', fields: { Title: 'Marantz 2270', 'Workflow Status': 'Listed, eBay' } },
    { id: 'rec3', fields: { Title: 'Pioneer SX-1250', 'Workflow Status': 'Accepted' } },
    { id: 'rec4', fields: { Title: 'Sold', 'Workflow Status': 'Shipped' } },
  ];

  test('postgres: subsets select by Workflow Status and enforce the source', () => withStore(async (store, seed) => {
    await seed(listings);
    const ready = await store.getRecords('approval-combined', { subset: 'ready-for-publishing' });
    assert.deepEqual(ready.map((r) => r.id), ['rec1']);

    const page = await store.getRecords('approval-combined', { subset: 'listings-page' });
    assert.deepEqual(page.map((r) => r.id).sort(), ['rec1', 'rec2']);

    await assert.rejects(
      store.getRecords('users', { subset: 'listings-page' }),
      (error: unknown) => error instanceof HttpError && error.statusCode === 400,
    );
  }));

  test('postgres: workflow-progress and parking-lot-arrival subsets select used-gear statuses only', () => withStore(async (store, seed) => {
    await seed([
      { id: 'a', fields: { 'Workflow Status': 'Accepted - Awaiting Arrival' } },
      { id: 'b', fields: { 'Workflow Status': 'Testing In Progress' } },
      { id: 'c', fields: { 'Workflow Status': 'Pending Review' } },
      { id: 'd', fields: { 'Workflow Status': 'Shipped' } },
    ]);
    assert.deepEqual((await store.getRecords('used-gear-workflow', { subset: 'workflow-progress' })).map((r) => r.id).sort(), ['a', 'b']);
    assert.deepEqual((await store.getRecords('used-gear-workflow', { subset: 'parking-lot-arrival' })).map((r) => r.id), ['a']);
    assert.deepEqual((await store.getRecords('used-gear-workflow', { subset: 'pending-review' })).map((r) => r.id), ['c']);
    assert.deepEqual((await store.getRecords('used-gear-workflow', { subset: 'parking-lot' })).map((r) => r.id).sort(), ['a', 'c']);
    await assert.rejects(
      store.getRecords('approval-combined', { subset: 'workflow-progress' }),
      (error: unknown) => error instanceof HttpError && error.statusCode === 400,
    );
  }));

  test('postgres: search is a case-insensitive substring match across the requested fields', () => withStore(async (store, seed) => {
    await seed(listings);
    const hits = await store.getRecords('approval-combined', { searchQuery: ' MCINTOSH ', searchFields: ['Title', 'Notes'] });
    assert.deepEqual(hits.map((r) => r.id), ['rec1']);
    const viaNotes = await store.getRecords('approval-combined', { searchQuery: 'tube', searchFields: ['Title', 'Notes'] });
    assert.deepEqual(viaNotes.map((r) => r.id), ['rec1']);
    const wildcard = await store.getRecords('approval-combined', { searchQuery: '%', searchFields: ['Title'] });
    assert.equal(wildcard.length, 0);
    const multiWord = await store.getRecords('approval-combined', { searchQuery: 'mcintosh tube', searchFields: ['Title', 'Notes'] });
    assert.deepEqual(multiWord.map((r) => r.id), ['rec1']);
    const noMatch = await store.getRecords('approval-combined', { searchQuery: 'mcintosh nonexistentword', searchFields: ['Title', 'Notes'] });
    assert.equal(noMatch.length, 0);
  }));

  test('postgres: includes keeps items that come with every item and drops boxes noted unusable', () => withStore(async (store, seed) => {
    await seed([
      { id: 'rec1', fields: { 'Original Box': ['Yes'], Remote: ['Yes'] } },
      { id: 'rec2', fields: { 'Original Box': 'Included', Remote: ['No'] } },
      { id: 'rec3', fields: { 'Original Box': ['Yes'], 'Internal Inclusion Notes': 'Box is unusable' } },
      { id: 'rec4', fields: { 'Original Box': ['Yes'], 'Testing Cosmetic Notes': 'box is a little rough' } },
      { id: 'rec5', fields: { 'Original Box': ['Other (describe in notes)'] } },
      { id: 'rec6', fields: { 'Original Box': ['Yes'], 'Inventory Notes': 'Original box, broken tonearm lift' } },
    ]);
    const boxes = await store.getRecords('approval-combined', { includes: ['box'] });
    assert.deepEqual(boxes.map((r) => r.id), ['rec1', 'rec2', 'rec4', 'rec6']);
    const boxAndRemote = await store.getRecords('approval-combined', { includes: ['box', 'remote'] });
    assert.deepEqual(boxAndRemote.map((r) => r.id), ['rec1']);
  }));

  test('postgres: pages, sorts and filters in the database and reports the total', () => withStore(async (store, seed) => {
    await seed([
      { id: 'rec1', fields: { Title: 'B', Price: 10, Status: 'Ready' } },
      { id: 'rec2', fields: { Title: 'A', Price: 200, Status: 'Ready' } },
      { id: 'rec3', fields: { Title: 'C', Price: 30, Status: 'Draft' } },
      { id: 'rec4', fields: { Title: 'D', Status: 'Ready' } },
    ]);
    const byPrice = await store.getRecordsPage!('approval-combined', { sort: { field: 'Price', direction: 'desc' }, maxRecords: 2 });
    assert.deepEqual(byPrice.records.map((r) => r.id), ['rec2', 'rec3']);
    assert.equal(byPrice.total, 4);
    const next = await store.getRecordsPage!('approval-combined', { sort: { field: 'Price', direction: 'desc' }, maxRecords: 2, offset: 2 });
    assert.deepEqual(next.records.map((r) => r.id), ['rec1', 'rec4']);
    const filtered = await store.getRecordsPage!('approval-combined', { filters: { Status: 'Ready' }, sort: { field: 'Title', direction: 'asc' }, maxRecords: 2 });
    assert.deepEqual(filtered.records.map((r) => r.fields.Title), ['A', 'B']);
    assert.equal(filtered.total, 3);
    const projected = await store.getRecordsPage!('approval-combined', { fields: ['Title'], sort: { field: 'Price', direction: 'asc' }, maxRecords: 1 });
    assert.equal(projected.total, 4);
    assert.deepEqual(projected.records[0].fields, { Title: 'B' });
    const either = await store.getRecordsPage!('approval-combined', { filters: { Status: ['Draft', 'Ready'] } });
    assert.equal(either.total, 4);
  }));

  test('postgres: SQL summary matches the in-memory approval rule', () => withStore(async (store, seed) => {
    const fieldSets: Array<Record<string, unknown>> = [
      { Approved: true }, { Approved: false }, { Approved: 'Yes' }, { Approved: ' APPROVED ' }, { Approved: 1 }, { Approved: 2 },
      { 'Shopify Approved': true }, { 'eBay Approved': true }, { Approved: false, 'eBay Approved': true }, { Title: 'none' }, { Approved: 'no' },
    ];
    await seed(fieldSets.map((fields, index) => ({ id: `rec${index}`, fields })));
    const expected = summarizeConfiguredRecords('approval-combined', await store.getRecords('approval-combined'));
    assert.deepEqual(await store.getRecordsSummary('approval-combined'), expected);
    assert.ok(expected.approved > 0 && expected.pending > 0);
  }));

  test('postgres: requested fields are projected in SQL and unrequested heavy fields are not returned', () => withStore(async (store, seed) => {
    await seed([{ id: 'recA', fields: { Title: 'A', 'Workflow Status': 'Ready', 'Workflow Image Metadata JSON': 'x'.repeat(1000) } }]);
    const [slim] = await store.getRecords('approval-combined', { fields: ['Title', 'Missing'], maxRecords: 10 });
    assert.deepEqual(slim.fields, { Title: 'A' });
    const [full] = await store.getRecords('approval-combined');
    assert.equal(Object.keys(full.fields).length, 3);
  }));

  test('postgres: equality formulas used by auth lookups, and others are rejected', () => withStore(async (store, seed) => {
    await seed([
      { id: 'u1', fields: { Email: 'Jane@Example.com', 'User Id': 'abc' } },
      { id: 'u2', fields: { Email: 'other@example.com', 'User Id': 'def' } },
    ]);
    assert.deepEqual((await store.getRecords('users', { filterByFormula: '{Email} = "Jane@Example.com"' })).map((r) => r.id), ['u1']);
    assert.deepEqual((await store.getRecords('users', { filterByFormula: 'LOWER({Email}) = "jane@example.com"' })).map((r) => r.id), ['u1']);
    assert.deepEqual((await store.getRecords('users', { filterByFormula: '{User Id} = "def"' })).map((r) => r.id), ['u2']);
    await assert.rejects(
      store.getRecords('users', { filterByFormula: 'OR({Email} = "a", {Email} = "b")' }),
      (error: unknown) => error instanceof HttpError && error.statusCode === 400,
    );
  }));

  test('postgres: null clears a field, deleted records stay hidden, missing records are 404', () => withStore(async (store, seed) => {
    await seed([{ id: 'rec1', fields: { Name: 'A', Order: 1 } }]);
    const updated = await store.updateRecord('user-guide', 'rec1', { Order: null });
    assert.deepEqual(updated.fields, { Name: 'A' });
    await store.deleteRecord('user-guide', 'rec1');
    assert.deepEqual(await store.getRecords('user-guide'), []);
    await assert.rejects(store.deleteRecord('user-guide', 'rec1'), (error: unknown) => error instanceof HttpError && error.statusCode === 404);
    await assert.rejects(store.updateRecord('user-guide', 'nope', { A: 1 }), (error: unknown) => error instanceof HttpError && error.statusCode === 404);
  }));

  test('postgres mirror: upserts the exact Airtable record, is idempotent, and soft-deletes', async () => {
    const harness = await createHarness();
    try {
      const table = { baseId: harness.baseId, tableId: harness.tableId };
      const mirror = createPostgresMirror(() => harness.pool, () => table);
      const record = { id: 'recAT1', fields: { Name: 'Vendor' }, createdTime: '2026-01-02T03:04:05.000Z' };

      await mirror.upsertRecord('shopify-vendors', record);
      await mirror.upsertRecord('shopify-vendors', { ...record, fields: { Name: 'Vendor 2' } });
      const fetched = await harness.store.getRecord('shopify-vendors', 'recAT1');
      assert.deepEqual(fetched.fields, { Name: 'Vendor 2' });
      assert.equal(fetched.createdTime, record.createdTime);
      assert.equal((await harness.store.getRecords('shopify-vendors')).length, 1);

      await mirror.markDeleted('shopify-vendors', 'recAT1');
      await assert.rejects(harness.store.getRecord('shopify-vendors', 'recAT1'), (error: unknown) => error instanceof HttpError && error.statusCode === 404);

      await mirror.upsertRecord('shopify-vendors', record);
      assert.deepEqual((await harness.store.getRecord('shopify-vendors', 'recAT1')).fields, { Name: 'Vendor' });
    } finally {
      await harness.cleanup();
    }
  });
}

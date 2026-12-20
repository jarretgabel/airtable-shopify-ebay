import { readAuditLog } from './auditLog.js';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { applyMigrations, loadMigrations } from '../db/migrator.js';
import { HttpError } from '../shared/errors.js';
import { createPostgresFirstListingStore } from './postgresFirstListingStore.js';
import { createPostgresListingStore } from './postgresListingStore.js';
import { copyAttachmentsForField } from '../db/copyAttachments.js';
import { isValidMediaKey, type MediaStore } from '../providers/media/mediaStore.js';
import type { ListingStore } from './listingStore.js';

// Needs a scratch Postgres: POSTGRES_TEST_URL=postgres://... npm test. Skipped otherwise.
const url = process.env.POSTGRES_TEST_URL;
const migrationsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../db/migrations');

test('postgres-first: an upload without a media store fails clearly and touches nothing', async () => {
  const pool = { connect: async () => { throw new Error('must not connect'); }, query: async () => { throw new Error('must not query'); } } as unknown as pg.Pool;
  const store = createPostgresFirstListingStore({ pool, resolveTable: () => ({ baseId: 'app1', tableId: 'tbl1' }), reader: {} as ListingStore, media: null });
  await assert.rejects(
    store.uploadAttachment('used-gear-workflow', 'rec1', 'fld1', { filename: 'a.jpg', contentType: 'image/jpeg', file: '' }),
    (e) => e instanceof HttpError && e.statusCode === 503 && e.code === 'MEDIA_STORE_UNAVAILABLE',
  );
});

test('media keys reject traversal and odd characters', () => {
  assert.equal(isValidMediaKey('tbl1/rec1/fld1/att1-photo.jpg'), true);
  assert.equal(isValidMediaKey('tbl1/../secret'), false);
  assert.equal(isValidMediaKey('tbl1//x'), false);
  assert.equal(isValidMediaKey('tbl1/a b'), false);
  assert.equal(isValidMediaKey(''), false);
});

if (!url) {
  test('postgres-first (skipped: POSTGRES_TEST_URL not set)', { skip: true }, () => undefined);
} else {
  async function harness() {
    const useTls = !/@(localhost|127\.0\.0\.1)/.test(url!);
    const pool = new pg.Pool({ connectionString: url, ssl: useTls ? { rejectUnauthorized: false } : false, max: 4 });
    const client = await pool.connect();
    await applyMigrations(client, await loadMigrations(migrationsDir));
    client.release();
    const baseId = `appTEST${randomBytes(4).toString('hex')}`;
    const tableId = 'tblTEST';
    await pool.query('INSERT INTO airtable_fields (base_id, table_id, field_id, name, type) VALUES ($1,$2,$3,$4,$5),($1,$2,$6,$7,$5)', [baseId, tableId, 'f1', 'Title', 'singleLineText', 'f2', 'Body']);
    await pool.query(`INSERT INTO records (base_id, table_id, record_id, fields, airtable_created_at) VALUES ($1,$2,'rec1','{"Title":"a","Body":"b"}'::jsonb, now())`, [baseId, tableId]);
    const resolveTable = () => ({ baseId, tableId });
    const reader = createPostgresListingStore({ pool, resolveTable });
    const store = createPostgresFirstListingStore({ pool, resolveTable, reader });
    return {
      pool, store, baseId, reader,
      async cleanup() {
        await pool.query('DELETE FROM workflow_images WHERE base_id = $1', [baseId]);
        await pool.query('DELETE FROM workflow_status_events WHERE base_id = $1', [baseId]);
        await pool.query('DELETE FROM write_outbox WHERE base_id = $1', [baseId]);
        await pool.query('DELETE FROM audit_log WHERE base_id = $1', [baseId]);
        await pool.query('DELETE FROM records WHERE base_id = $1', [baseId]);
        await pool.query('DELETE FROM airtable_fields WHERE base_id = $1', [baseId]);
        await pool.end();
      },
    };
  }

  test('postgres-first: update commits to records and the audit log together, unknown fields dropped, nothing queued for Airtable', async () => {
    const h = await harness();
    try {
      const rec = await h.store.updateRecord('user-guide', 'rec1', { Title: 'new', Nope: 1, Body: null });
      assert.deepEqual(rec.fields, { Title: 'new' });
      assert.deepEqual((await h.reader.getRecord('user-guide', 'rec1')).fields, { Title: 'new' });
      const log = await h.pool.query('SELECT op, fields FROM audit_log WHERE base_id = $1', [h.baseId]);
      assert.deepEqual(log.rows, [{ op: 'update', fields: { Title: 'new', Body: null } }]);
      await assert.rejects(h.store.updateRecord('user-guide', 'missing', { Title: 'x' }), (e) => e instanceof HttpError && e.statusCode === 404);
      await assert.rejects(h.store.updateRecord('user-guide', 'rec1', { Nope: 1 }), (e) => e instanceof HttpError && e.statusCode === 422);
      assert.equal((await h.pool.query('SELECT 1 FROM audit_log WHERE base_id = $1', [h.baseId])).rowCount, 1);
      assert.equal((await h.pool.query('SELECT 1 FROM write_outbox WHERE base_id = $1', [h.baseId])).rowCount, 0);
    } finally {
      await h.cleanup();
    }
  });

  test('postgres-first: saving workflow image metadata also fills workflow_images, and an update replaces the rows', async () => {
    const h = await harness();
    try {
      await h.pool.query(`INSERT INTO airtable_fields (base_id, table_id, field_id, name, type) VALUES ($1,'tblTEST','f3','Workflow Image Metadata JSON','multilineText')`, [h.baseId]);
      const entry = (url: string, sortOrder: number) => ({ url, filename: 'a.jpg', alt: '', sortOrder, sourceStage: 'photos', includedInListing: true });
      await h.store.updateRecord('user-guide', 'rec1', { 'Workflow Image Metadata JSON': JSON.stringify([entry('u1', 0), entry('u2', 1)]) });
      assert.equal((await h.pool.query('SELECT 1 FROM workflow_images WHERE base_id = $1', [h.baseId])).rowCount, 2);
      await h.store.updateRecord('user-guide', 'rec1', { 'Workflow Image Metadata JSON': JSON.stringify([entry('u2', 0)]) });
      const rows = await h.pool.query('SELECT url FROM workflow_images WHERE base_id = $1', [h.baseId]);
      assert.deepEqual(rows.rows, [{ url: 'u2' }]);
    } finally {
      await h.cleanup();
    }
  });

  test('postgres-first: invalid select and number values are rejected up front and nothing is queued', async () => {
    const h = await harness();
    try {
      await h.pool.query(`INSERT INTO airtable_fields (base_id, table_id, field_id, name, type, options) VALUES ($1,'tblTEST','f4','Grade','singleSelect','{"choices":[{"name":"A"}]}'::jsonb)`, [h.baseId]);
      await assert.rejects(h.store.updateRecord('user-guide', 'rec1', { Grade: 'Z' }), (e) => e instanceof HttpError && e.statusCode === 422);
      await assert.rejects(h.store.createRecord('user-guide', { Title: 't', Grade: 'Z' }), (e) => e instanceof HttpError && e.statusCode === 422);
      assert.equal((await h.pool.query('SELECT 1 FROM write_outbox WHERE base_id = $1', [h.baseId])).rowCount, 0);
      await h.store.updateRecord('user-guide', 'rec1', { Grade: 'A' });
      await h.store.updateRecord('user-guide', 'rec1', { Grade: 'New option' }, { typecast: true });
    } finally {
      await h.cleanup();
    }
  });

  test('postgres-first: create, update and delete are logged and nothing is queued for Airtable', async () => {
    const h = await harness();
    try {
      const made = await h.store.createRecord('user-guide', { Title: 'x' });
      await h.store.updateRecord('user-guide', made.id, { Title: 'y' });
      await h.store.deleteRecord('user-guide', made.id);
      assert.equal((await h.pool.query('SELECT 1 FROM write_outbox WHERE base_id = $1 AND record_id = $2', [h.baseId, made.id])).rowCount, 0);
      const log = await h.pool.query('SELECT op FROM audit_log WHERE base_id = $1 AND record_id = $2 ORDER BY id', [h.baseId, made.id]);
      assert.deepEqual(log.rows.map((r) => r.op), ['create', 'update', 'delete']);
      const history = await readAuditLog(h.pool, h.baseId, 'tblTEST', made.id);
      assert.deepEqual(history.map((e) => e.op), ['delete', 'update', 'create']);
    } finally {
      await h.cleanup();
    }
  });

  test('postgres-first: every item needs its own SKU, even inside a pickup group', async () => {
    const h = await harness();
    try {
      await h.pool.query(`INSERT INTO airtable_fields (base_id, table_id, field_id, name, type) VALUES ($1,'tblTEST','f5','SKU','singleLineText'),($1,'tblTEST','f6','Pick Up ID','singleLineText')`, [h.baseId]);
      await h.store.updateRecord('user-guide', 'rec1', { SKU: '100', 'Pick Up ID': 'P1' });
      const conflict = (e: unknown) => e instanceof HttpError && e.statusCode === 422;
      await assert.rejects(h.store.createRecord('user-guide', { Title: 'b', SKU: '100', 'Pick Up ID': 'P1' }), conflict);
      await assert.rejects(h.store.createRecord('user-guide', { Title: 'c', SKU: ' 100 ' }), conflict);
      const other = await h.store.createRecord('user-guide', { Title: 'd', SKU: '101', 'Pick Up ID': 'P1' });
      await assert.rejects(h.store.updateRecord('user-guide', other.id, { SKU: '100' }), conflict);
      await h.store.updateRecord('user-guide', other.id, { Title: 'renamed', 'Pick Up ID': 'P2' });
      await h.store.updateRecord('user-guide', 'rec1', { SKU: '100' });
    } finally {
      await h.cleanup();
    }
  });

  function fakeMedia(): MediaStore & { objects: Map<string, Buffer> } {
    const objects = new Map<string, Buffer>();
    return {
      objects,
      put: async (key, body) => { objects.set(key, body); },
      header: async (key) => objects.get(key)?.subarray(0, 64) ?? null,
      get: async () => null,
      copy: async () => {},
      remove: async (key) => { objects.delete(key); },
      signedPutUrl: async (key) => `https://put.example/${key}`,
      signedUrl: async (key) => `https://signed.example/${key}`,
      publicUrl: (key) => `/api/media/${key}`,
    };
  }

  async function withImagesField(h: Awaited<ReturnType<typeof harness>>) {
    await h.pool.query('INSERT INTO airtable_fields (base_id, table_id, field_id, name, type) VALUES ($1, $2, $3, $4, $5)', [h.baseId, 'tblTEST', 'fldImg', 'Images', 'multipleAttachments']);
  }

  test('postgres-first: an upload goes to S3, is recorded on the record, queues no Airtable write, and survives a later update', async () => {
    const h = await harness();
    try {
      await withImagesField(h);
      const media = fakeMedia();
      const store = createPostgresFirstListingStore({
        pool: h.pool, resolveTable: () => ({ baseId: h.baseId, tableId: 'tblTEST' }),
        reader: h.reader, media,
      });
      await store.uploadAttachment('used-gear-workflow', 'rec1', 'fldImg', { filename: 'My Photo.jpg', contentType: 'image/jpeg', file: Buffer.from('abc').toString('base64') });
      await assert.rejects(store.uploadAttachment('used-gear-workflow', 'rec1', 'f1', { filename: 'x', contentType: 'x', file: '' }), (e) => e instanceof HttpError && e.statusCode === 400);

      const images = (await h.reader.getRecord('user-guide', 'rec1')).fields.Images as Array<Record<string, unknown>>;
      assert.equal(images.length, 1);
      assert.match(String(images[0].s3Key), /^tblTEST\/rec1\/fldImg\/att[0-9a-f]{16}-My-Photo\.jpg$/);
      assert.equal(media.objects.get(String(images[0].s3Key))?.toString(), 'abc');
      assert.equal((await h.pool.query('SELECT 1 FROM write_outbox WHERE base_id = $1', [h.baseId])).rowCount, 0);

      // A later update must not wipe the S3-only attachment.
      await store.updateRecord('user-guide', 'rec1', { Title: 'edited' });
      const after = (await h.reader.getRecord('user-guide', 'rec1')).fields.Images as unknown[];
      assert.equal(after.length, 1);
    } finally {
      await h.cleanup();
    }
  });

  test('copy attachments: dry run counts, apply copies to S3 and repoints Postgres, rerun skips', async () => {
    const h = await harness();
    try {
      await withImagesField(h);
      const old = [{ id: 'attA', url: 'https://airtable.example/a', filename: 'a.jpg', type: 'image/jpeg', size: 3, thumbnails: { large: { url: 'x' } } }];
      await h.pool.query(`UPDATE records SET fields = fields || $3::jsonb WHERE base_id = $1 AND record_id = $2`, [h.baseId, 'rec1', JSON.stringify({ Images: old })]);
      const media = fakeMedia();
      const base = {
        client: h.pool, baseId: h.baseId, tableId: 'tblTEST', fieldName: 'Images', media,
        records: [{ id: 'rec1', fields: { Images: old } }],
        download: async () => Buffer.from('abc'),
      };
      const dry = await copyAttachmentsForField({ ...base, apply: false });
      assert.deepEqual(dry, { records: 1, files: 1, bytes: 3, copied: 0, skipped: 0 });
      assert.equal(media.objects.size, 0);

      const applied = await copyAttachmentsForField({ ...base, apply: true });
      assert.equal(applied.copied, 1);
      const stored = (await h.reader.getRecord('user-guide', 'rec1')).fields.Images as Array<Record<string, unknown>>;
      assert.equal(stored[0].s3Key, 'tblTEST/rec1/attA/a.jpg');
      assert.equal(stored[0].url, '/api/media/tblTEST/rec1/attA/a.jpg');
      assert.equal(stored[0].airtableUrl, 'https://airtable.example/a');
      assert.equal('thumbnails' in stored[0], false);

      const again = await copyAttachmentsForField({ ...base, apply: true });
      assert.deepEqual([again.copied, again.skipped], [0, 1]);
    } finally {
      await h.cleanup();
    }
  });
}

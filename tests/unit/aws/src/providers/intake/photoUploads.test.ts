import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import type { S3Client as S3ClientType } from '@aws-sdk/client-s3';
import { archiveIntakePhotos } from '../../../../../../aws/src/providers/intake/photoArchive.js';
import { reservePhotoUploads } from '../../../../../../aws/src/providers/intake/photoUploadLimits.js';
import { createS3MediaStore, type MediaStore } from '../../../../../../aws/src/providers/media/mediaStore.js';

const { S3Client } = createRequire(new URL('../../../../../../aws/package.json', import.meta.url))('@aws-sdk/client-s3') as { S3Client: new (config: object) => S3ClientType };
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

test('upload links sign the exact type and size', async () => {
  const client = new S3Client({ region: 'us-east-1', credentials: { accessKeyId: 'test', secretAccessKey: 'test' }, requestChecksumCalculation: 'WHEN_REQUIRED' });
  const store = createS3MediaStore({ bucket: 'b', publicBaseUrl: '', client });
  const url = new URL(await store.signedPutUrl('uploads/x', 'image/jpeg', 900, 1234));
  assert.equal(url.searchParams.get('X-Amz-SignedHeaders'), 'content-length;content-type;host');
  assert.equal(url.searchParams.get('x-amz-checksum-crc32'), null);
});

function fakeArchive(files: Record<string, Buffer>, metadata = '') {
  const saved: Array<{ folderKey: string; filename: string; contentType: string }> = [];
  const updates: Array<Record<string, unknown>> = [];
  const run = (jobs: Parameters<typeof archiveIntakePhotos>[0]) => archiveIntakePhotos(jobs, {
    store: { get: async (key: string) => files[key] ?? null } as unknown as MediaStore,
    archive: async ({ folderKey, original }) => {
      saved.push({ folderKey, filename: original.filename, contentType: original.contentType });
      const file = { id: original.filename, filename: original.filename, url: `https://media/${original.filename}` };
      return { folderId: folderKey, original: file, processed: file };
    },
    getRecord: async (_source, id) => ({ id, createdTime: '', fields: { 'Workflow Image Metadata JSON': metadata } }),
    updateRecord: async (_source, id, fields) => { updates.push(fields); return { id, createdTime: '', fields }; },
  });
  return { run, saved, updates };
}

test('copies photos onto their items with distinct, repeatable names and keeps staff photos', async () => {
  const staffPhoto = JSON.stringify([{ url: 'https://media/staff.jpg', filename: 'staff.jpg', sourceStage: 'photos' }]);
  const { run, saved, updates } = fakeArchive({ 'uploads/a': JPEG, 'uploads/b': PNG }, staffPhoto);
  await run([{ recordId: 'rec1', uploadIds: ['a', 'b'] }]);
  const firstNames = saved.map((file) => file.filename);
  assert.equal(new Set(firstNames).size, 2);
  assert.deepEqual(saved.map((file) => file.contentType), ['image/jpeg', 'image/png']);
  const records = JSON.parse(String(updates[0]['Workflow Image Metadata JSON'])) as Array<{ filename: string; sourceStage: string }>;
  assert.deepEqual(records.map((record) => record.sourceStage), ['intake', 'intake', 'photos']);

  await run([{ recordId: 'rec1', uploadIds: ['a', 'b'] }]);
  assert.deepEqual(saved.slice(2).map((file) => file.filename), firstNames);
});

test('skips unreadable photos but keeps the rest', async () => {
  const { run, saved, updates } = fakeArchive({ 'uploads/a': JPEG, 'uploads/bad': Buffer.from('nope') });
  await run([{ recordId: 'rec1', uploadIds: ['bad', 'gone', 'a'] }, { recordId: 'rec2', uploadIds: ['gone'] }]);
  assert.equal(saved.length, 1);
  assert.equal(updates.length, 1);
});

test('photo limits: counts, blocks one visitor, pauses the site, and stops without a database', async () => {
  const queries: string[] = [];
  const pool = (ipDay: number, siteDay: number) => ({
    query: async (text: string) => { queries.push(text); return { rows: [{ ip_day: ipDay, site_day: siteDay }] }; },
  });
  await reservePhotoUploads('1.2.3.4', 40, { hashKey: 'k', pool: pool(160, 500) });
  assert.equal(queries.filter((text) => text.startsWith('INSERT')).length, 1);
  await assert.rejects(reservePhotoUploads('1.2.3.4', 1, { hashKey: 'k', pool: pool(200, 500) }), { code: 'INTAKE_RATE_LIMITED' });
  await assert.rejects(reservePhotoUploads('1.2.3.4', 1, { hashKey: 'k', pool: pool(0, 2000) }), { code: 'INTAKE_UPLOADS_UNAVAILABLE' });
  await assert.rejects(reservePhotoUploads('1.2.3.4', 1, { hashKey: 'k', pool: null }), { code: 'INTAKE_UPLOADS_UNAVAILABLE' });
  assert.equal(queries.filter((text) => text.startsWith('INSERT')).length, 1);
});

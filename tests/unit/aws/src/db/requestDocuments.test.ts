import test from 'node:test';
import assert from 'node:assert/strict';
import { documentFilename, listRequestDocuments, requestIdOfSubmission, saveRequestDocument } from '../../../../../aws/src/db/requestDocuments.js';
import { isValidMediaKey, type MediaStore } from '../../../../../aws/src/providers/media/mediaStore.js';

const URL_ = 'https://www.jotform.com/uploads/rav/form/123/Gear%20list%20(1).xlsx';

function fakes(rows: Array<Record<string, unknown>[]> = []) {
  const queries: Array<{ sql: string; params: unknown[] }> = [];
  const puts: string[] = [];
  const db = { query: async (sql: string, params: unknown[] = []) => { queries.push({ sql, params }); return { rows: rows.shift() ?? [] }; } };
  const media = {
    put: async (key: string) => { assert.equal(queries.length, 0, 'the file is stored before its row'); puts.push(key); },
    signedUrl: async (key: string, seconds: number) => `signed:${key}:${seconds}`,
  } as unknown as MediaStore;
  return { db, media, queries, puts };
}

test('every item of a request shares one request ID', () => {
  assert.equal(requestIdOfSubmission('6612-slot3'), '6612');
  assert.equal(requestIdOfSubmission('6612'), '6612');
  assert.equal(requestIdOfSubmission('api-ab-1-slot2'), 'api-ab-1');
});

test('a document is stored where the public route cannot serve it, with its own name kept', async () => {
  const { db, media, queries, puts } = fakes();
  await saveRequestDocument(db, media, '6612-slot3', { sourceUrl: URL_, body: Buffer.from('xlsx'), contentType: 'application/x' });
  assert.match(puts[0] ?? '', /^crm\/request-documents\/6612\/[0-9a-f]{20}-Gear-list-1-?\.xlsx$/);
  assert.equal(isValidMediaKey(puts[0] ?? ''), true);
  assert.equal(queries[0]?.params[0], '6612');
  assert.equal(queries[0]?.params[2], 'Gear list (1).xlsx');
  assert.match(queries[0]?.sql ?? '', /ON CONFLICT \(submission_id, source_id\) DO NOTHING/);
});

test('an item lists the documents of its whole request with links that expire', async () => {
  const { db, media, queries } = fakes([[{ submission_id: '6612-slot3' }], [{ filename: 'a.pdf', content_type: 'application/pdf', bytes: '10', s3_key: 'crm/a.pdf' }]]);
  assert.deepEqual(await listRequestDocuments(db, media, 'rec1'), [{ filename: 'a.pdf', contentType: 'application/pdf', bytes: 10, url: 'signed:crm/a.pdf:3600' }]);
  assert.deepEqual(queries[1]?.params, ['6612']);
});

test('an item that did not come from a quote request has no documents', async () => {
  const { db, media, queries } = fakes([[{ submission_id: null }]]);
  assert.deepEqual(await listRequestDocuments(db, media, 'rec1'), []);
  assert.equal(queries.length, 1);
});

test('a link with no readable name still gets one', () => {
  assert.equal(documentFilename('not a link'), 'document');
  assert.equal(documentFilename('https://example.com/%E0%A4%A'), 'document');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { archiveIntakeDocuments } from '../../../../../../aws/src/providers/intake/documentArchive.js';
import { saveRequestDocument } from '../../../../../../aws/src/db/requestDocuments.js';
import type { MediaStore } from '../../../../../../aws/src/providers/media/mediaStore.js';
import { PDF, zipOf } from '../../documentFixtures.js';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const uploadsOf = (files: Record<string, Buffer>) => ({ get: async (key: string) => files[key] ?? null }) as unknown as MediaStore;

test('saves each document once per request, privately, under its own name', async () => {
  const puts: Array<[string, string]> = [];
  const inserts: unknown[][] = [];
  const media = { put: async (key: string, _body: Buffer, type: string) => { puts.push([key, type]); } } as unknown as MediaStore;
  const db = { query: async (_sql: string, params: unknown[] = []) => { inserts.push(params); return { rows: [] }; } };
  const run = () => archiveIntakeDocuments(
    { submissionId: 'api-req', documents: [{ id: A, name: 'Gear list (1).pdf' }] },
    { uploads: uploadsOf({ [`uploads/${A}`]: PDF }), media, save: (...args) => saveRequestDocument(db, ...args) },
  );
  await run();
  await run();
  assert.match(puts[0]?.[0] ?? '', /^crm\/request-documents\/api-req\/[0-9a-f]{20}-/);
  assert.equal(puts[0]?.[1], 'application/pdf');
  assert.deepEqual([inserts[0]?.[0], inserts[0]?.[2]], ['api-req', 'Gear list (1).pdf']);
  assert.deepEqual(puts[1], puts[0]);
  assert.equal(inserts[1]?.[1], inserts[0]?.[1], 'a retry uses the same source ID, so the row is not repeated');
});

test('skips a file that is missing or was swapped after the check, and saves the rest', async () => {
  const saved: string[] = [];
  await archiveIntakeDocuments(
    { submissionId: 'api-req', documents: [{ id: A, name: 'photos.zip' }, { id: 'gone', name: 'x.pdf' }, { id: B, name: 'list.pdf' }] },
    { uploads: uploadsOf({ [`uploads/${A}`]: zipOf(['setup.exe']), [`uploads/${B}`]: PDF }), media: {} as MediaStore, save: async (_media, _id, document) => { saved.push(document.filename); } },
  );
  assert.deepEqual(saved, ['list.pdf']);
});

test('a storage or database failure is thrown, so AWS tries again', async () => {
  await assert.rejects(archiveIntakeDocuments(
    { submissionId: 'api-req', documents: [{ id: A, name: 'list.pdf' }] },
    { uploads: uploadsOf({ [`uploads/${A}`]: PDF }), media: {} as MediaStore, save: async () => { throw new Error('db down'); } },
  ), /db down/);
});

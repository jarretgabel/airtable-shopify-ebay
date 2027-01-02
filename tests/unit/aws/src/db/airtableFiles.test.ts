import assert from 'node:assert/strict';
import test from 'node:test';
import { filesOf, planFiles, saveFile, storageKey, type AirtableFile } from '../../../../../aws/src/db/airtableFiles.js';
import type { AppContents } from '../../../../../aws/src/db/airtableInApp.js';
import { isValidMediaKey, type MediaStore } from '../../../../../aws/src/providers/media/mediaStore.js';

const att = (id: string, filename = 'a.jpg') => ({ id, filename, type: 'image/jpeg', size: 3 });
const file: AirtableFile = { id: 'att1', field: 'Picture', position: 0, filename: 'a.jpg', type: 'image/jpeg', size: 3 };
const source = { baseId: 'b', tableId: 't', recordId: 'rec1' };

/** Records what is stored, in order. */
function fakes() {
  const steps: string[] = [];
  const rows: unknown[][] = [];
  const media = { put: async (key: string) => { steps.push(key); } } as unknown as MediaStore;
  const db = { query: async (_sql: string, values: unknown[]) => { steps.push('row'); rows.push(values); return { rows: [] }; } };
  return { steps, rows, media, db: db as unknown as Parameters<typeof saveFile>[0] };
}

test('lists every file with the field and place it came from', () => {
  const files = filesOf({ Name: 'Pat', Tags: ['x'], 'Linked': [{ id: 'rec9' }], Picture: [att('att1'), att('att2', 'b.jpg')], 'Picture 2': [att('att3')] });
  assert.deepEqual(files.map((entry) => [entry.id, entry.field, entry.position]), [['att1', 'Picture', 0], ['att2', 'Picture', 1], ['att3', 'Picture 2', 0]]);
});

test('skips files already copied and requests the app has', () => {
  const app: AppContents = { itemsByRequest: new Map([['1234567890123456789', 1]]), mailingList: new Set() };
  const row = (id: string, fields: Record<string, unknown>) => ({ id, tableId: 't', createdTime: '', fields });
  const plan = planFiles([
    row('rec1', { Picture: [att('att1'), att('att2')] }),
    row('rec2', { Picture: [att('att3')], 'Get Page URL': 'https://www.jotform.com/edit/1234567890123456789' }),
    row('rec3', { Picture: [att('att1')] }),
  ], new Set(['att1']), app);
  assert.deepEqual(plan.map((request) => [request.recordId, request.files.map((entry) => entry.id)]), [['rec1', ['att2']]]);
});

test('storage names are safe, private and never clash', () => {
  for (const filename of ['../../é photo (1).JPG', '...', 'x'.repeat(300) + '.png']) {
    const key = storageKey('rec1', { ...file, filename });
    assert.ok(isValidMediaKey(key) && key.startsWith('crm/airtable-requests/rec1/att1-'), key);
  }
  assert.notEqual(storageKey('rec1', file), storageKey('rec1', { ...file, id: 'att2' }));
});

test('the row is saved after the file and points to it', async () => {
  const { steps, rows, media, db } = fakes();
  await saveFile(db, media, source, file, Buffer.from('abc'));
  assert.deepEqual(steps, [storageKey('rec1', file), 'row']);
  assert.deepEqual(rows[0], ['att1', 'b', 't', 'rec1', 'Picture', 0, 'a.jpg', 'image/jpeg', 3, storageKey('rec1', file), null]);
});

test('a cut-off download saves nothing', async () => {
  const { steps, media, db } = fakes();
  await assert.rejects(saveFile(db, media, source, file, Buffer.from('ab')), /is 2 bytes, but Airtable says 3/);
  assert.deepEqual(steps, []);
});

test('an iPhone photo that cannot be converted still keeps its original', async () => {
  const { steps, rows, media, db } = fakes();
  const broken = Buffer.from('\0\0\0\0ftypheic', 'latin1');
  assert.deepEqual(await saveFile(db, media, source, { ...file, size: broken.length }, broken), { viewFailed: true });
  assert.deepEqual([steps.length, rows[0][10]], [2, null]);
});

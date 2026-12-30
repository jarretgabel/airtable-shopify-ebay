import test from 'node:test';
import assert from 'node:assert/strict';
import type { ClientBase } from 'pg';
import { planTableCopy, stableJson, toCopiedFields, type AirtableRow } from '../../../../../aws/src/db/airtableCopy.js';

const table = { id: 'tbl1', name: 'Tubes' };
const row = (id: string, fields: Record<string, unknown>): AirtableRow => ({ id, createdTime: '2026-01-02T03:04:05.000Z', fields });
const fakeClient = (rows: unknown[]) => ({ query: async () => ({ rows }) }) as unknown as ClientBase;

test('attachments keep their details but not the links, and everything else is untouched', () => {
  const fields = {
    Photo: [{ id: 'att1', filename: 'a.jpg', size: 5, type: 'image/jpeg', url: 'https://x/1', thumbnails: { small: { url: 'https://x/2' } } }],
    'Receipt Items': ['rec1', 'rec2'],
    SKU: { text: '14027' },
    Site: [{ id: 'other', url: 'https://keep.example' }],
  };
  assert.deepEqual(toCopiedFields(fields), { ...fields, Photo: [{ id: 'att1', filename: 'a.jpg', size: 5, type: 'image/jpeg' }] });
});

test('the same values in another key order count as the same', () => {
  assert.equal(stableJson({ b: 1, a: { d: [1, { z: 1, y: 2 }], c: null } }), stableJson({ a: { c: null, d: [1, { y: 2, z: 1 }] }, b: 1 }));
  assert.notEqual(stableJson({ a: [1, 2] }), stableJson({ a: [2, 1] }));
});

test('records are sorted into new, changed, the same and gone', async () => {
  const stored = [
    { record_id: 'same', fields: { b: 1, a: 2 }, gone_at: null },
    { record_id: 'edited', fields: { a: 1 }, gone_at: null },
    { record_id: 'back', fields: { a: 1 }, gone_at: new Date() },
    { record_id: 'left', fields: {}, gone_at: null },
    { record_id: 'left-before', fields: {}, gone_at: new Date() },
  ];
  const plan = await planTableCopy(fakeClient(stored), 'app1', table, [row('same', { a: 2, b: 1 }), row('edited', { a: 2 }), row('back', { a: 1 }), row('new', {})]);
  assert.deepEqual([plan.added.map((r) => r.id), plan.changed.map((r) => r.id), plan.same, plan.goneIds], [['new'], ['edited', 'back'], 1, ['left']]);
});

test('an empty answer for a table that was copied before stops the run', async () => {
  await assert.rejects(planTableCopy(fakeClient([{ record_id: 'a', fields: {}, gone_at: null }]), 'app1', table, []), /Tubes came back empty/);
  assert.equal((await planTableCopy(fakeClient([]), 'app1', table, [])).added.length, 0);
});

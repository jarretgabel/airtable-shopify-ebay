import test from 'node:test';
import assert from 'node:assert/strict';
import type { ClientBase } from 'pg';
import { planTableCopy, stableJson, toCopiedFields, type AirtableRow } from '../../../../../aws/src/db/airtableCopy.js';
import { isOnAppMailingList, isRequestInApp, type AppContents } from '../../../../../aws/src/db/airtableInApp.js';

const table = { id: 'tbl1', name: 'Tubes' };
const row = (id: string, fields: Record<string, unknown>): AirtableRow => ({ id, createdTime: '2026-01-02T03:04:05.000Z', fields });
const fakeClient = (rows: unknown[]) => ({ query: async () => ({ rows }) }) as unknown as ClientBase;

test('attachments keep their details but not the links, the clock field is dropped, and everything else is untouched', () => {
  const fields = {
    Photo: [{ id: 'att1', filename: 'a.jpg', size: 5, type: 'image/jpeg', url: 'https://x/1', thumbnails: { small: { url: 'https://x/2' } } }],
    'Receipt Items': ['rec1', 'rec2'],
    SKU: { text: '14027' },
    Site: [{ id: 'other', url: 'https://keep.example' }],
  };
  assert.deepEqual(toCopiedFields({ ...fields, 'Current Time': 'now' }), { ...fields, Photo: [{ id: 'att1', filename: 'a.jpg', size: 5, type: 'image/jpeg' }] });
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

test('records the app has are not copied, and an earlier copy is dropped', async () => {
  const stored = [{ record_id: 'copied', fields: {}, gone_at: null }];
  const plan = await planTableCopy(fakeClient(stored), 'app1', table, [row('copied', {}), row('never-copied', {}), row('missing', {})], ({ id }) => id !== 'missing');
  assert.deepEqual([plan.added.map((r) => r.id), plan.inApp, plan.repeatIds, plan.goneIds], [['missing'], 2, ['copied'], []]);
});

const app: AppContents = { itemsByRequest: new Map([['1234567890123456789', 2]]), mailingList: new Set(['pat@example.com']) };
const link = { 'Get Page URL': 'https://www.jotform.com/edit/1234567890123456789?x=1' };

test('a request counts as in the app only when all its items are there', () => {
  assert.equal(isRequestInApp(row('a', { ...link, Brand: 'Denon', 'Model 2': 'MC275' }), app), true);
  assert.equal(isRequestInApp(row('a', { ...link, Brand: 'Denon', 'Brand 2': 'McIntosh', 'Brand 10': 'KEF' }), app), false);
  assert.equal(isRequestInApp(row('a', { Brand: 'Denon', 'Submission ID': 1234567890123456800 }), app), false, 'no page link');
});

test('mailing list people are matched by email, whatever the capitals', () => {
  assert.equal(isOnAppMailingList(row('a', { Email: ' Pat@Example.com ' }), app), true);
  assert.equal(isOnAppMailingList(row('a', { Email: 'sam@example.com' }), app), false);
  assert.equal(isOnAppMailingList(row('a', {}), app), false);
});

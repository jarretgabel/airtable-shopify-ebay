import test from 'node:test';
import assert from 'node:assert/strict';
import { listOlderQuotes, quoteItems } from '../../../../../aws/src/db/olderQuotes.js';
import type { MediaStore } from '../../../../../aws/src/providers/media/mediaStore.js';

const media = { signedUrl: async (key: string) => `signed:${key}` } as unknown as MediaStore;

test('offer lines split into an item and its amount, which can be blank', () => {
  assert.deepEqual(quoteItems('McIntosh MA6500 ... $ 1,300.00\nMcIntosh MC110 ... $\n\nNo price line'), [
    { name: 'McIntosh MA6500', amount: 1300 }, { name: 'McIntosh MC110', amount: null }, { name: 'No price line', amount: null },
  ]);
  assert.deepEqual(quoteItems(undefined), []);
});

test('a quote keeps its details, and only its own files', async () => {
  const results = [
    [{ record_id: 'q1', airtable_created_at: '2025-01-20T12:00:00Z', fields: { 'Receipt Number': 2447, 'Receipt Type': 'Pickup', 'Payment Method': 'Venmo', 'Items Offer Total': 650, 'Quick Quote': 'VTL ST-85 ... $ 650.00' } },
      { record_id: 'q2', airtable_created_at: null, fields: { 'Items Offer Total': 0 } }],
    [{ record_id: 'q1', filename: 'r.pdf', content_type: 'application/pdf', key: 'crm/r.pdf' }],
  ];
  const quotes = await listOlderQuotes({ query: async () => ({ rows: results.shift() ?? [] }) }, media, ['pat@example.com']);
  assert.deepEqual(quotes, [
    { id: 'q1', number: '2447', createdAt: '2025-01-20T12:00:00.000Z', method: 'Pickup', pickupAt: null, paidBy: 'Venmo', items: [{ name: 'VTL ST-85', amount: 650 }], total: 650, files: [{ filename: 'r.pdf', isPhoto: false, url: 'signed:crm/r.pdf' }] },
    { id: 'q2', number: null, createdAt: null, method: null, pickupAt: null, paidBy: null, items: [], total: null, files: [] },
  ]);
});

test('no address matches nothing, without asking the database', async () => {
  assert.deepEqual(await listOlderQuotes({ query: async () => { throw new Error('asked'); } }, media, []), []);
});

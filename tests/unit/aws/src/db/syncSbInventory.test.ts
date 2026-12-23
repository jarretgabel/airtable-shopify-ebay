import assert from 'node:assert/strict';
import test from 'node:test';
import { extractSku, planSbInventorySync, type MirrorRecord, type SbRecord } from '../../../../../aws/src/db/syncSbInventory.js';

test('extractSku reads the barcode field shape and plain strings', () => {
  assert.equal(extractSku({ SKU: { text: ' 12345 ' } }), '12345');
  assert.equal(extractSku({ SKU: '12345' }), '12345');
  assert.equal(extractSku({ SKU: undefined }), '');
  assert.equal(extractSku({}), '');
});

test('plans a create for a SKU with no existing mirror row', () => {
  const sb: SbRecord[] = [{ id: 'recSB1', fields: { SKU: { text: '100' }, Status: 'Tested', Make: 'Krell' } }];
  const plan = planSbInventorySync(sb, new Map());
  assert.equal(plan.summary.creates, 1);
  assert.equal(plan.rows[0]?.action, 'create');
  assert.deepEqual(plan.rows[0]?.createFields, { SKU: { text: '100' }, Status: 'Tested', Make: 'Krell' });
});

test('plans an update only for fields that actually differ, ignoring blank SB values', () => {
  const sb: SbRecord[] = [{ id: 'recSB2', fields: { SKU: { text: '200' }, Status: 'Shipped', Make: '', Model: 'KSA-50' } }];
  const mirror = new Map<string, MirrorRecord>([
    ['200', { recordId: 'recDEST2', sku: '200', fields: { Status: 'Tested', Make: 'Krell', Model: 'KSA-50' } }],
  ]);
  const plan = planSbInventorySync(sb, mirror);
  const row = plan.rows[0]!;
  assert.equal(row.action, 'update');
  assert.deepEqual(row.changes, { Status: { from: 'Tested', to: 'Shipped' } });
});

test('marks a row unchanged when mapped fields already match', () => {
  const sb: SbRecord[] = [{ id: 'recSB3', fields: { SKU: { text: '300' }, Status: 'Shipped' } }];
  const mirror = new Map<string, MirrorRecord>([
    ['300', { recordId: 'recDEST3', sku: '300', fields: { Status: 'Shipped' } }],
  ]);
  const plan = planSbInventorySync(sb, mirror);
  assert.equal(plan.rows[0]?.action, 'unchanged');
});

test('skips records with no SKU and flags duplicate SKUs within the source', () => {
  const sb: SbRecord[] = [
    { id: 'recSB4', fields: { Status: 'Shipped' } },
    { id: 'recSB5', fields: { SKU: { text: '400' }, Status: 'Shipped' } },
    { id: 'recSB6', fields: { SKU: { text: '400' }, Status: 'Tested' } },
  ];
  const plan = planSbInventorySync(sb, new Map());
  assert.equal(plan.summary.skippedNoSku, 1);
  assert.equal(plan.summary.skippedDuplicateSku, 2);
  assert.equal(plan.rows.find((r) => r.sbRecordId === 'recSB5')?.action, 'skip-duplicate-sku');
  assert.equal(plan.rows.find((r) => r.sbRecordId === 'recSB6')?.action, 'skip-duplicate-sku');
});

test('never includes SKU itself among patched fields on an update', () => {
  const sb: SbRecord[] = [{ id: 'recSB7', fields: { SKU: { text: '500' }, Status: 'Shipped' } }];
  const mirror = new Map<string, MirrorRecord>([
    ['500', { recordId: 'recDEST7', sku: '500', fields: { SKU: { text: 'different-looking-but-irrelevant' }, Status: 'Tested' } }],
  ]);
  const plan = planSbInventorySync(sb, mirror);
  assert.deepEqual(Object.keys(plan.rows[0]!.changes), ['Status']);
});

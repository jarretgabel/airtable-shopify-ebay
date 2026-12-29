import assert from 'node:assert/strict';
import test from 'node:test';
import { parseDifferent, parseMerge } from '../../../../../../aws/src/handlers/crm/mergeInput.js';

const A = '11111111-1111-4111-8111-11111111111a';
const B = '22222222-2222-4222-8222-22222222222b';

test('a merge names one contact to keep and at least one other', () => {
  assert.deepEqual(parseMerge({ keepId: A, mergeIds: [B, B.toUpperCase()] }), { keepId: A, mergeIds: [B] });
  assert.throws(() => parseMerge({ keepId: A, mergeIds: [] }), /at least 1/);
  assert.throws(() => parseMerge({ keepId: A, mergeIds: [B, A.toUpperCase()] }), /also in the list/);
  assert.throws(() => parseMerge({ keepId: 'x', mergeIds: [B] }), /keepId is not valid/);
  assert.throws(() => parseMerge({ keepId: A, mergeIds: B }), /mergeIds is not valid/);
});

test('different people are named by at least two list keys', () => {
  assert.deepEqual(parseDifferent({ keys: [`c:${A}`, 'b:pat lee'] }), [`c:${A}`, 'b:pat lee']);
  assert.throws(() => parseDifferent({ keys: [`c:${A}`, `c:${A}`] }), /at least 2/);
  assert.throws(() => parseDifferent({ keys: [`c:${A}`, 'x:1'] }), /not valid/);
});

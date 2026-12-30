import test from 'node:test';
import assert from 'node:assert/strict';
import { buildUsedGearItemTitle, resolveUsedGearItemTitleForSave } from '../../../../../../aws/src/shared/contracts/usedGearItemTitle.js';

const recordId = 'recAbCdEfGh123456';
const current = { make: 'MIT', model: 'MI-330' };
const save = (currentTitle: string, next = current) => resolveUsedGearItemTitleForSave({ recordId, currentTitle, current, next });

test('auto-built titles carry no record ID', () => {
  assert.equal(buildUsedGearItemTitle(current), 'MIT MI-330');
});

test('saving cleans an old ID out of the title', () => {
  assert.equal(save('MIT MI-330 - AbCdEfGh123456'), 'MIT MI-330');
  assert.equal(save('MIT MI-330 Proline - AbCdEfGh123456'), 'MIT MI-330 Proline');
});

test('an auto-built title follows make and model changes', () => {
  const next = { make: 'MIT', model: 'MI-350' };
  assert.equal(save('MIT MI-330', next), 'MIT MI-350');
  assert.equal(save('MIT MI-330 - AbCdEfGh123456', next), 'MIT MI-350');
  assert.equal(save('', next), 'MIT MI-350');
});

test('a title staff wrote is kept, even when make or model changes', () => {
  const title = 'MIT MI-330 Shotgun - 1 Meter - RCA';
  assert.equal(save(title), title);
  assert.equal(save(title, { make: 'MIT', model: 'MI-350' }), title);
});

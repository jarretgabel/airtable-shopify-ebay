import test from 'node:test';
import assert from 'node:assert/strict';
import {
  UNUSABLE_BOX_PATTERN,
  getInclusionStatus,
  hasIncludedItems,
  isBoxNotedUnusable,
  listIncludedItems,
  parseIncludedItemKeys,
} from '../../../../../aws/src/shared/includedItems.js';

test('select values: Yes and Included mean has, No and N/A mean missing, Other and empty are unknown', () => {
  assert.equal(getInclusionStatus({ 'Original Box': ['Yes'] }, 'box'), 'has');
  assert.equal(getInclusionStatus({ Manual: ['Included'] }, 'manual'), 'has');
  assert.equal(getInclusionStatus({ Remote: 'yes' }, 'remote'), 'has');
  assert.equal(getInclusionStatus({ Remote: ['N/A'] }, 'remote'), 'missing');
  assert.equal(getInclusionStatus({ 'Power Cable': ['No'] }, 'powerCable'), 'missing');
  assert.equal(getInclusionStatus({ 'Original Box': ['Other (describe in notes)'] }, 'box'), 'unknown');
  assert.equal(getInclusionStatus({}, 'box'), 'unknown');
});

test('a box noted as unusable does not count, mild wear still does', () => {
  const box = (note: string, field = 'Internal Inclusion Notes') => ({ 'Original Box': ['Yes'], [field]: note });
  assert.equal(getInclusionStatus(box('Box is unusable, foam missing'), 'box'), 'missing');
  assert.equal(getInclusionStatus(box('Boxes - broken', 'Inventory Notes'), 'box'), 'missing');
  assert.equal(getInclusionStatus(box('Crushed box, tossed it'), 'box'), 'missing');
  assert.equal(getInclusionStatus(box('box is a little rough', 'Testing Cosmetic Notes'), 'box'), 'has');
  assert.equal(getInclusionStatus(box('box is a little water damaged'), 'box'), 'has');
  assert.equal(getInclusionStatus(box('Original box, broken tonearm lift'), 'box'), 'has');
  assert.equal(getInclusionStatus(box('Mint - new in box'), 'box'), 'has');
});

test('notes in different fields are not read as one sentence', () => {
  assert.equal(isBoxNotedUnusable({ 'Additional Items': 'Box', 'Testing Notes': 'broken' }), false);
});

test('the shared pattern compiles as a plain regular expression', () => {
  assert.doesNotThrow(() => new RegExp(UNUSABLE_BOX_PATTERN, 'i'));
  assert.ok(!/\\b|\(\?[=!<]/.test(UNUSABLE_BOX_PATTERN), 'no \\b or lookarounds, so Postgres reads it the same way');
});

test('hasIncludedItems needs every key; no keys means no filter', () => {
  const fields = { 'Original Box': ['Yes'], Remote: ['Yes'], Manual: ['No'] };
  assert.equal(hasIncludedItems(fields, ['box', 'remote']), true);
  assert.equal(hasIncludedItems(fields, ['box', 'manual']), false);
  assert.equal(hasIncludedItems(fields, []), true);
  assert.deepEqual(listIncludedItems(fields), ['box', 'remote']);
});

test('parseIncludedItemKeys accepts names people use and reports the rest', () => {
  assert.deepEqual(parseIncludedItemKeys('box, Remote Control,power cord'), { keys: ['box', 'remote', 'powerCable'], unknown: [] });
  assert.deepEqual(parseIncludedItemKeys(['Original Box', 'powerCable', 'box']), { keys: ['box', 'powerCable'], unknown: [] });
  assert.deepEqual(parseIncludedItemKeys(['stands']), { keys: [], unknown: ['stands'] });
  assert.deepEqual(parseIncludedItemKeys(undefined), { keys: [], unknown: [] });
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { imageRoleKey, planImageRoleList } from '../../../../../aws/src/db/imageRoleListPlan.js';

const rows = (...names: string[]) => names.map((name, index) => ({ id: `rec${index}`, name }));

test('imageRoleKey ignores case, spaces, commas and hyphens', () => {
  assert.equal(imageRoleKey('Side, Left Angle'), imageRoleKey('side left angle'));
  assert.equal(imageRoleKey('Head-shell'), imageRoleKey('Headshell'));
  assert.notEqual(imageRoleKey('Connector'), imageRoleKey('Connectors'));
});

test('planImageRoleList keeps exact names, renames loose matches, creates and removes the rest', () => {
  const plan = planImageRoleList(rows('Front', 'Side, Left', 'Interior', 'Headshell'), ['Front', 'Side Left', 'Headshell', 'Tubes']);
  assert.deepEqual(plan.keep.map((row) => row.name), ['Front', 'Headshell']);
  assert.deepEqual(plan.rename, [{ id: 'rec1', from: 'Side, Left', to: 'Side Left' }]);
  assert.deepEqual(plan.create, ['Tubes']);
  assert.deepEqual(plan.remove.map((row) => row.name), ['Interior']);
  assert.deepEqual(plan.duplicates, []);
});

test('planImageRoleList uses aliases for names that are worded differently', () => {
  const plan = planImageRoleList(rows('Side, Right Angle'), ['Side Right Angle'], { 'side angle right': 'Side Right Angle' });
  assert.deepEqual(plan.rename, [{ id: 'rec0', from: 'Side, Right Angle', to: 'Side Right Angle' }]);
});

test('planImageRoleList removes later rows that repeat a role', () => {
  const plan = planImageRoleList(rows('Front', 'front'), ['Front']);
  assert.deepEqual(plan.keep.map((row) => row.id), ['rec0']);
  assert.deepEqual(plan.duplicates.map((row) => row.id), ['rec1']);
});

test('planImageRoleList rejects a target list that names a role twice', () => {
  assert.throws(() => planImageRoleList([], ['Head-shell', 'Headshell']), /twice/);
});

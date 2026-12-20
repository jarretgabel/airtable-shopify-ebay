import test from 'node:test';
import assert from 'node:assert/strict';
import { canRemoveIssueImage } from '../../../../../../aws/src/handlers/issues/issues.js';

const image = { uploadedBy: { name: 'Sam', email: 'Sam@x.com' } };

test('the uploader can remove their own screenshot, whatever their role', () => {
  assert.equal(canRemoveIssueImage(image, { name: 'Sam', email: 'sam@x.com' }, 'tester'), true);
  assert.equal(canRemoveIssueImage(image, { name: 'Sam', email: 'sam@x.com' }, 'photographer'), true);
});

test('full-access roles can remove anyone\'s screenshot', () => {
  for (const role of ['admin', 'owner', 'developer'] as const) {
    assert.equal(canRemoveIssueImage(image, { name: 'Dev', email: 'dev@x.com' }, role), true, role);
  }
});

test('other people cannot remove a screenshot', () => {
  assert.equal(canRemoveIssueImage(image, { name: 'Pat', email: 'pat@x.com' }, 'tester'), false);
  assert.equal(canRemoveIssueImage({ uploadedBy: { name: 'Unknown', email: '' } }, { name: 'Pat', email: '' }, 'photographer'), false);
});

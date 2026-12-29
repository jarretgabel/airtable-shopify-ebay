import test from 'node:test';
import assert from 'node:assert/strict';
import { APP_PAGES, normalizeAllowedPages } from '../../../../../aws/src/shared/appPages.js';

test('admins get every page except the CRM, including HiFi Shark and Image Lab', () => {
  const pages = normalizeAllowedPages([...APP_PAGES], 'admin');

  assert.deepEqual(pages, APP_PAGES.filter((page) => page !== 'people'));
  assert.equal(pages.includes('market'), true);
  assert.equal(pages.includes('imagelab'), true);
});

test('owner keeps HiFi Shark access', () => {
  const pages = normalizeAllowedPages([...APP_PAGES], 'owner');

  assert.equal(pages.includes('market'), true);
});

test('developers keep the full page bundle', () => {
  assert.deepEqual(normalizeAllowedPages([...APP_PAGES], 'developer'), [...APP_PAGES]);
});

test('non-tester roles get Image Lab according to their role bundle', () => {
  assert.deepEqual(normalizeAllowedPages([...APP_PAGES], 'photographer'), ['dashboard', 'issues', 'workflow-guide', 'inventory', 'photography-queue', 'photos', 'imagelab']);
  assert.deepEqual(normalizeAllowedPages([...APP_PAGES], 'tester'), ['dashboard', 'issues', 'workflow-guide', 'inventory', 'testing-queue', 'testing']);
});

test('admins keep every page the retired processor role had, even from a stale stored bundle', () => {
  const retiredProcessorPages = ['dashboard', 'issues', 'seo', 'seo-stereobuyers', 'workflow-guide', 'manual-intake', 'create-intake-item', 'jotform', 'jotform-audit', 'parking-lot', 'trash-review', 'inventory', 'testing-queue', 'photography-queue', 'testing', 'photos', 'listings', 'post-publish', 'archive', 'shopify', 'ebay', 'market', 'settings', 'notifications', 'imagelab'] as const;
  const pages = normalizeAllowedPages(['dashboard'], 'admin');

  for (const page of retiredProcessorPages) {
    assert.equal(pages.includes(page), true, page);
  }
});

test('limited-role normalization does not expand beyond the provided bundle', () => {
  const pages = normalizeAllowedPages(['dashboard', 'photos'], 'photographer');

  assert.equal(pages.includes('dashboard'), true);
  assert.equal(pages.includes('photos'), true);
  assert.equal(pages.includes('photography-queue'), false);
  assert.equal(pages.includes('imagelab'), false);
});

test('every role gets Workflow Hub, even from a stored bundle that predates it', () => {
  for (const role of ['admin', 'owner', 'developer', 'tester', 'photographer'] as const) {
    assert.equal(normalizeAllowedPages(['dashboard'], role).includes('inventory'), true, role);
  }
});

test('only developers get the CRM, even from a stored bundle that has it', () => {
  assert.equal(normalizeAllowedPages(['people'], 'developer').includes('people'), true);
  for (const role of ['admin', 'owner', 'tester', 'photographer'] as const) {
    assert.equal(normalizeAllowedPages(['people'], role).includes('people'), false, role);
  }
});

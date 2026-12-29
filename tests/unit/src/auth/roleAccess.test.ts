import { describe, expect, it } from 'vitest';
import type { AppPage } from '@/auth/pages';
import { ASSIGNABLE_PAGES } from '@/auth/pages';
import { canViewItemField, getRoleDefaultPages, normalizeRolePages } from '@/auth/roleAccess';
import { USER_ROLE_OPTIONS } from '@/stores/auth/authTypes';

// Pages the retired processor role could open. Admin must keep every one of them.
const RETIRED_PROCESSOR_PAGES: AppPage[] = [
  'dashboard',
  'issues',
  'seo',
  'seo-stereobuyers',
  'workflow-guide',
  'manual-intake',
  'create-intake-item',
  'jotform',
  'jotform-audit',
  'parking-lot',
  'trash-review',
  'inventory',
  'testing-queue',
  'photography-queue',
  'testing',
  'photos',
  'listings',
  'post-publish',
  'archive',
  'shopify',
  'ebay',
  'market',
  'settings',
  'notifications',
  'imagelab',
];

describe('roleAccess', () => {
  it('includes jotform-audit in the default bundles for admin, owner, and developer', () => {
    expect(getRoleDefaultPages('admin')).toContain('jotform-audit');
    expect(getRoleDefaultPages('owner')).toContain('jotform-audit');
    expect(getRoleDefaultPages('developer')).toContain('jotform-audit');
  });

  it('gives admin every page the retired processor role had', () => {
    expect(getRoleDefaultPages('admin')).toEqual(expect.arrayContaining(RETIRED_PROCESSOR_PAGES));
    expect(normalizeRolePages([], 'admin')).toEqual(expect.arrayContaining(RETIRED_PROCESSOR_PAGES));
  });

  it('limits the intake API test page to developers', () => {
    expect(getRoleDefaultPages('developer')).toContain('intake-api-test');
    expect(normalizeRolePages([], 'developer')).toContain('intake-api-test');
    for (const role of ['admin', 'owner', 'tester', 'photographer'] as const) {
      expect(normalizeRolePages(['intake-api-test'], role)).not.toContain('intake-api-test');
    }
    expect(ASSIGNABLE_PAGES).not.toContain('intake-api-test');
  });

  it('limits the CRM to developers, even from a stored bundle that has it', () => {
    expect(normalizeRolePages([], 'developer')).toContain('people');
    for (const role of ['admin', 'owner', 'tester', 'photographer'] as const) {
      expect(getRoleDefaultPages(role)).not.toContain('people');
      expect(normalizeRolePages(['people'], role)).not.toContain('people');
    }
  });

  it('no longer offers a processor role', () => {
    expect(USER_ROLE_OPTIONS.map((option) => option.value)).not.toContain('processor');
  });

  it('does not expand limited-role pages beyond the provided bundle', () => {
    const pages = normalizeRolePages(['dashboard', 'photos'], 'photographer');

    expect(pages).toEqual(expect.arrayContaining(['dashboard', 'photos', 'workflow-guide', 'issues', 'inventory']));
    expect(pages).not.toContain('photography-queue');
    expect(pages).not.toContain('imagelab');
  });

  it('gives every role Workflow Hub, even from a stored bundle that predates it', () => {
    for (const option of USER_ROLE_OPTIONS) {
      expect(getRoleDefaultPages(option.value)).toContain('inventory');
      expect(normalizeRolePages(['dashboard'], option.value)).toContain('inventory');
    }
  });

  it('hides Cost and seller contact from testers and photographers only', () => {
    for (const field of ['Cost', 'Purchase Price', 'Acquired From', 'Seller Email', 'Seller Phone', 'Seller Zip Code', 'Seller Location']) {
      expect(canViewItemField('tester', field)).toBe(false);
      expect(canViewItemField('photographer', field)).toBe(false);
      for (const role of ['admin', 'owner', 'developer'] as const) {
        expect(canViewItemField(role, field)).toBe(true);
      }
    }
    expect(canViewItemField('tester', 'SKU')).toBe(true);
    expect(canViewItemField('photographer', 'Make')).toBe(true);
  });
});

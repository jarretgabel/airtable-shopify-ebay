import type { AppPage } from '@/auth/pages';
import type { UserRole } from '@/stores/auth/authTypes';
import { FINANCE_ONLY_ITEM_FIELDS } from '@contracts/financeOnlyItemFields';

const TESTER_PAGES: AppPage[] = ['dashboard', 'issues', 'workflow-guide', 'inventory', 'testing-queue', 'testing'];
const PHOTOGRAPHER_PAGES: AppPage[] = ['dashboard', 'issues', 'workflow-guide', 'inventory', 'photography-queue', 'photos', 'imagelab'];
const DEVELOPER_PAGES: AppPage[] = [
  'dashboard',
  'sales',
  'seo',
  'seo-stereobuyers',
  'assistant-insights',
  'issues',
  'people',
  'workflow-guide',
  'workflow-guide-editor',
  'manual-intake',
  'create-intake-item',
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
  'jotform',
  'jotform-audit',
  'intake-api-test',
  'market',
  'settings',
  'notifications',
  'imagelab',
  'users',
];

export function hasFullAccessRole(role: UserRole): boolean {
  return role === 'admin' || role === 'owner' || role === 'developer';
}

// Cost and earnings: admin, owner and developer only.
export function canViewFinance(role: UserRole): boolean {
  return role === 'admin' || role === 'owner' || role === 'developer';
}

// Item fields only finance roles see; the API strips the same list for other roles.
export { FINANCE_ONLY_ITEM_FIELDS };

export function canViewItemField(role: UserRole, fieldName: string): boolean {
  return canViewFinance(role) || !FINANCE_ONLY_ITEM_FIELDS.includes(fieldName);
}

export function isDeveloperRole(role: UserRole): boolean {
  return role === 'developer';
}

// The CRM (`people`) is developers-only while it is being tested. To open it up, add `people` back here, in
// aws/src/shared/appPages.ts, and relax the /api/dashboard/crm/ rule in aws/src/shared/access.ts.
export const ROLE_ALLOWED_PAGES: Record<UserRole, AppPage[]> = {
  admin: [
    'dashboard',
    'sales',
    'seo',
    'seo-stereobuyers',
    'assistant-insights',
    'issues',
    'workflow-guide',
    'workflow-guide-editor',
    'manual-intake',
    'create-intake-item',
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
    'jotform',
    'jotform-audit',
    'market',
    'settings',
    'notifications',
    'imagelab',
    'users',
  ],
  owner: [
    'dashboard',
    'sales',
    'seo',
    'seo-stereobuyers',
    'assistant-insights',
    'issues',
    'workflow-guide',
    'workflow-guide-editor',
    'manual-intake',
    'create-intake-item',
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
    'jotform',
    'jotform-audit',
    'market',
    'settings',
    'notifications',
    'imagelab',
    'users',
  ],
  developer: DEVELOPER_PAGES,
  tester: TESTER_PAGES,
  photographer: PHOTOGRAPHER_PAGES,
};

export const WORKFLOW_DASHBOARD_PAGES: AppPage[] = [
  'manual-intake',
  'jotform',
  'inventory',
  'parking-lot',
  'trash-review',
  'testing-queue',
  'photography-queue',
  'testing',
  'photos',
  'post-publish',
  'archive',
];

export function getRoleDefaultPages(role: UserRole): AppPage[] {
  return [...ROLE_ALLOWED_PAGES[role]];
}

export function getRoleAssignablePages(role: UserRole): AppPage[] {
  return [...ROLE_ALLOWED_PAGES[role]];
}

export function normalizeRolePages(pages: AppPage[], role: UserRole): AppPage[] {
  if (hasFullAccessRole(role)) {
    return [...ROLE_ALLOWED_PAGES[role]];
  }

  const roleAllowedPages = ROLE_ALLOWED_PAGES[role];
  const allowedSet = new Set(roleAllowedPages);
  const nextPages = new Set(pages.filter((page) => allowedSet.has(page)));

  // Keep the shared reference guide available to existing users whose stored page bundles predate it.
  if (allowedSet.has('workflow-guide')) {
    nextPages.add('workflow-guide');
  }

  // Every user can file and follow issues, including those whose stored bundles predate it.
  if (allowedSet.has('issues')) {
    nextPages.add('issues');
  }

  // Every user can open Workflow Hub, including those whose stored bundles predate it.
  if (allowedSet.has('inventory')) {
    nextPages.add('inventory');
  }

  if (nextPages.has('manual-intake') && allowedSet.has('create-intake-item')) {
    nextPages.add('create-intake-item');
  }

  if (nextPages.has('jotform') && allowedSet.has('jotform-audit')) {
    nextPages.add('jotform-audit');
  }

  return roleAllowedPages.filter((page) => nextPages.has(page));
}

export function canAccessWorkflowDashboard(accessiblePages: AppPage[]): boolean {
  return WORKFLOW_DASHBOARD_PAGES.some((page) => accessiblePages.includes(page));
}

export function canAccessCommerceDashboard(accessiblePages: AppPage[]): boolean {
  return accessiblePages.includes('shopify') || accessiblePages.includes('listings') || accessiblePages.includes('ebay');
}
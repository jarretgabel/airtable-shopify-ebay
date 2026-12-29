export const APP_PAGES = [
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
  'market',
  'settings',
  'notifications',
  'imagelab',
  'users',
] as const;

export type AppPage = (typeof APP_PAGES)[number];
export type UserRole = 'admin' | 'owner' | 'developer' | 'tester' | 'photographer';

export function hasFullAccessRole(role: UserRole): boolean {
  return role === 'admin' || role === 'owner' || role === 'developer';
}

// The CRM (`people`) is developers-only while it is being tested; src/auth/roleAccess.ts and access.ts match.
const DEVELOPER_ONLY_PAGES: AppPage[] = ['people'];
const FULL_ACCESS_PAGES: AppPage[] = APP_PAGES.filter((page) => !DEVELOPER_ONLY_PAGES.includes(page));

const ROLE_ALLOWED_PAGES: Record<UserRole, AppPage[]> = {
  admin: FULL_ACCESS_PAGES,
  owner: FULL_ACCESS_PAGES,
  developer: [...APP_PAGES],
  tester: ['dashboard', 'issues', 'workflow-guide', 'inventory', 'testing-queue', 'testing'],
  photographer: ['dashboard', 'issues', 'workflow-guide', 'inventory', 'photography-queue', 'photos', 'imagelab'],
};

export function isAppPage(value: string): value is AppPage {
  return APP_PAGES.includes(value as AppPage);
}

export function normalizeAllowedPages(pages: AppPage[], role: UserRole): AppPage[] {
  const uniquePages = Array.from(new Set(pages.filter(isAppPage)));
  if (hasFullAccessRole(role)) {
    return [...ROLE_ALLOWED_PAGES[role]];
  }

  const allowedSet = new Set(ROLE_ALLOWED_PAGES[role]);
  const nextPages = new Set(uniquePages.filter((page) => allowedSet.has(page)));

  if (allowedSet.has('workflow-guide')) {
    nextPages.add('workflow-guide');
  }

  if (allowedSet.has('issues')) {
    nextPages.add('issues');
  }

  // Workflow Hub is open to every role, including users whose stored Allowed Pages predate it.
  if (allowedSet.has('inventory')) {
    nextPages.add('inventory');
  }

  if (nextPages.has('manual-intake') && allowedSet.has('create-intake-item')) {
    nextPages.add('create-intake-item');
  }

  if (nextPages.has('jotform') && allowedSet.has('jotform-audit')) {
    nextPages.add('jotform-audit');
  }

  return ROLE_ALLOWED_PAGES[role].filter((page) => nextPages.has(page));
}

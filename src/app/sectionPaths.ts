/**
 * Sub-pages that ride on an existing page permission, so no one's page access changes:
 * the CRM pages use the Contacts permission (`people`), the Marketing pages use the SEO one (`seo`).
 * One list here, used by the router, the route guard and the sidebar.
 */
export const CRM_SUB_PATHS = [
  '/crm/contacts',
  '/crm/today',
  '/crm/pipeline',
  '/crm/inbox',
  '/crm/follow-ups',
  '/crm/reviews',
  '/crm/replies',
  '/crm/duplicates',
  '/crm/wants',
  '/crm/pickups',
  '/crm/trade-ins',
  '/crm/vendors',
] as const;

export const MARKETING_SUB_PATHS = [
  '/marketing/visibility',
  '/marketing/topics',
  '/marketing/content',
  '/marketing/facts',
] as const;

const CRM_PROFILE = /^\/crm\/contacts\/[^/]+$/;

export function isCrmPath(path: string): boolean {
  return (CRM_SUB_PATHS as readonly string[]).includes(path) || CRM_PROFILE.test(path);
}

export function isMarketingPath(path: string): boolean {
  return (MARKETING_SUB_PATHS as readonly string[]).includes(path);
}

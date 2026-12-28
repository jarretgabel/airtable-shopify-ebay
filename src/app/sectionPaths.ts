/**
 * Sub-pages that ride on an existing page permission, so no one's page access changes:
 * the CRM pages use the Contacts permission (`people`), the Marketing pages use the SEO one (`seo`).
 * One list here, used by the router, the route guard and the sidebar.
 */
export const CRM_SUB_PATHS = [
  '/crm/contacts',
  '/crm/today',
  '/crm/leads',
  '/crm/deals',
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
  '/crm/email',
  '/crm/calendar',
  '/crm/reports',
  '/crm/settings',
] as const;

export const MARKETING_SUB_PATHS = [
  '/marketing/visibility',
  '/marketing/topics',
  '/marketing/content',
  '/marketing/facts',
] as const;

const CRM_RECORD = /^\/crm\/(?:contacts|leads|deals|email)\/[^/]+$/;

export function isCrmPath(path: string): boolean {
  return (CRM_SUB_PATHS as readonly string[]).includes(path) || CRM_RECORD.test(path);
}

export function isMarketingPath(path: string): boolean {
  return (MARKETING_SUB_PATHS as readonly string[]).includes(path);
}

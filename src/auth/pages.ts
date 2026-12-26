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
  'jotform',
  'jotform-audit',
  'intake-api-test',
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
  'users',
] as const;

export type AppPage = (typeof APP_PAGES)[number];

export interface PageDefinition {
  label: string;
  path: string;
  adminOnly?: boolean;
}

export const PAGE_DEFINITIONS: Record<AppPage, PageDefinition> = {
  dashboard: { label: 'Dashboard', path: '/dashboard' },
  sales: { label: 'Revenue', path: '/sales' },
  seo: { label: 'SEO: Resolution AV', path: '/seo' },
  'seo-stereobuyers': { label: 'SEO: Stereobuyers', path: '/seo-stereobuyers' },
  'assistant-insights': { label: 'AI Assistant Audit', path: '/assistant-insights' },
  issues: { label: 'Issues', path: '/issues' },
  people: { label: 'Contacts', path: '/crm/contacts' },
  'workflow-guide': { label: 'User Guide', path: '/workflow-guide' },
  'workflow-guide-editor': { label: 'User Guide Admin', path: '/workflow-guide/edit', adminOnly: true },
  'manual-intake': { label: 'Manual Intake', path: '/manual-intake' },
  'create-intake-item': { label: 'Create Intake Item', path: '/create-intake-item' },
  jotform: { label: 'Quote Requests', path: '/quote-requests' },
  'jotform-audit': { label: 'Raw Form Feed', path: '/jotform-audit' },
  // Developer-only test form for the intake submission API.
  'intake-api-test': { label: 'Intake API Test', path: '/intake-api-test' },
  inventory: { label: 'Workflow Hub', path: '/workflow-hub' },
  listings: { label: 'Listings', path: '/listings' },
  'post-publish': { label: 'Post-Publish', path: '/post-publish' },
  archive: { label: 'Completed Shipments', path: '/completed-shipments' },
  shopify: { label: 'Shopify Products', path: '/shopify' },
  market: { label: 'Market Prices', path: '/market' },
  'parking-lot': { label: 'Parking Lot', path: '/parking-lot' },
  'trash-review': { label: 'Trash Review', path: '/trash-review' },
  'testing-queue': { label: 'Testing Queue', path: '/testing' },
  'photography-queue': { label: 'Photography Queue', path: '/photography' },
  testing: { label: 'Testing', path: '/testing' },
  photos: { label: 'Photos', path: '/photography' },
  settings: { label: 'Settings', path: '/account/settings' },
  notifications: { label: 'Notifications', path: '/account/notifications' },
  imagelab: { label: 'Image Lab', path: '/imagelab' },
  ebay: { label: 'eBay', path: '/ebay' },
  users: { label: 'User Management', path: '/account/users', adminOnly: true },
};

export const ASSIGNABLE_PAGES: AppPage[] = APP_PAGES.filter((page) => page !== 'users' && page !== 'intake-api-test' && page !== 'workflow-guide-editor' && page !== 'settings' && page !== 'notifications' && page !== 'testing' && page !== 'photos');

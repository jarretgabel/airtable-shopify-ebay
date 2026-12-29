import { type AppPage } from '@/auth/pages';

export interface UserPageAccessGroup {
  key: string;
  title: string;
  description: string;
  pages: AppPage[];
}

export const USER_PAGE_ACCESS_GROUPS: UserPageAccessGroup[] = [
  {
    key: 'core',
    title: 'Core Workspace',
    description: 'Primary day-to-day pages for dashboard, directory, listings, and the role-appropriate commerce utilities. Every role always has Workflow Hub; testers and photographers do not see Cost or seller contact details.',
    pages: ['dashboard', 'inventory', 'listings', 'shopify', 'market', 'imagelab', 'ebay'],
  },
  {
    key: 'business',
    title: 'Revenue, SEO and People',
    description: 'Cost, earnings and buyers (admin, owner and developer), the CRM (developer only while it is being tested), the SEO & AI dashboards and assistant usage (owner and developer only).',
    pages: ['sales', 'seo', 'seo-stereobuyers', 'assistant-insights', 'people'],
  },
  {
    key: 'intake',
    title: 'Used Gear Intake',
    description: 'Quote Requests (with its Trash view) and Parking Lot are the intake workflow assignments and should be granted intentionally. Trash Review access goes with Quote Requests.',
    pages: ['jotform', 'parking-lot', 'trash-review'],
  },
  {
    key: 'utility',
    title: 'Reference Tools',
    description: 'Reference-only utilities and source feeds that do not belong to the workflow intake queue. HiFi Shark is admin/owner/developer only, and Image Lab is available to every non-tester role.',
    pages: ['market', 'imagelab', 'issues'],
  },
  {
    key: 'workflow',
    title: 'Workflow Queues',
    description: 'Dedicated queue pages for testing and photography handoffs.',
    pages: ['testing-queue', 'photography-queue'],
  },
  {
    key: 'post-publish',
    title: 'Post-Publish',
    description: 'Marketplace follow-through after Listings hands work off to stale and sold-ready lifecycle buckets.',
    pages: ['post-publish'],
  },
  {
    key: 'archive',
    title: 'Archive',
    description: 'Completed shipped items retained for lookup after the active post-publish workflow is finished.',
    pages: ['archive'],
  },
  {
    key: 'forms',
    title: 'Workflow Forms',
    description: 'Direct forms used by intake, testing, and photography operators to complete stage work.',
    pages: ['manual-intake', 'testing', 'photos'],
  },
  {
    key: 'developer',
    title: 'Developer Tools',
    description: 'Developer-only diagnostics and messaging surfaces outside the standard workflow pages.',
    pages: ['settings', 'notifications'],
  },
];
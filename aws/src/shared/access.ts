import type { APIGatewayProxyEventV2 } from 'aws-lambda';
import { readSessionTokenFromEvent } from '../handlers/auth/sessionCookie.js';
import { resolveSession } from '../providers/auth/service.js';
import { requireSessionCsrf } from './csrf.js';
import { HttpError } from './errors.js';
import { hasFullAccessRole, type AppPage } from './appPages.js';
import { requireSecret } from './secrets.js';

interface RouteAccessRequirement {
  adminOnly?: boolean;
  // Exact roles allowed, for data narrower than the full-access roles (for example cost and earnings).
  roles?: string[];
  anyPage?: AppPage[];
}

const WORKFLOW_ACCESS_PAGES: AppPage[] = [
  'manual-intake',
  'inventory',
  'parking-lot',
  'trash-review',
  'testing-queue',
  'photography-queue',
  'testing',
  'photos',
];

export type AuthenticatedUser = Awaited<ReturnType<typeof resolveSession>>;

function requireAnyAllowedPage(user: AuthenticatedUser, pages: AppPage[]): void {
  if (pages.some((page) => user.allowedPages.includes(page))) {
    return;
  }

  throw new HttpError(403, 'You do not have access to this area.', {
    service: 'auth',
    code: 'AUTH_FORBIDDEN',
    retryable: false,
  });
}

function requireAdmin(user: AuthenticatedUser): void {
  if (hasFullAccessRole(user.role)) {
    return;
  }

  throw new HttpError(403, 'A full-access role is required.', {
    service: 'auth',
    code: 'AUTH_ADMIN_REQUIRED',
    retryable: false,
  });
}

function isConfiguredRecordsListPath(event: APIGatewayProxyEventV2): boolean {
  const path = (event.rawPath || event.requestContext?.http?.path || '').replace(/\/+$/, '');
  return path === '/api/airtable/configured-records' || path === '/api/records/configured-records';
}

function resolveAirtableRequirement(event: APIGatewayProxyEventV2): RouteAccessRequirement {
  const source = event.pathParameters?.source || event.queryStringParameters?.source || '';
  switch (source.trim()) {
    case 'users':
      return { adminOnly: true, anyPage: ['users'] };
    case 'user-guide':
      return { adminOnly: true, anyPage: ['workflow-guide-editor'] };
    case 'inventory-directory':
      // Listing every row is the Workflow Hub directory, so only Workflow Hub users may do it.
      // Testing and Photos still read and save single records through this source.
      if (isConfiguredRecordsListPath(event)) {
        return { anyPage: ['inventory'] };
      }
      return { anyPage: WORKFLOW_ACCESS_PAGES };
    case 'used-gear-workflow':
      return { anyPage: WORKFLOW_ACCESS_PAGES };
    case 'approval-ebay':
      return { anyPage: ['listings'] };
    case 'approval-shopify':
      return { anyPage: ['listings'] };
    case 'approval-combined':
      return { anyPage: ['listings'] };
    case 'shopify-vendors':
      return { anyPage: ['listings'] };
    case 'workflow-image-roles':
      return { anyPage: [...WORKFLOW_ACCESS_PAGES, 'listings'] };
    default:
      return { anyPage: WORKFLOW_ACCESS_PAGES };
  }
}

export function resolveRouteAccessRequirement(event: APIGatewayProxyEventV2): RouteAccessRequirement {
  const path = event.rawPath || event.requestContext?.http?.path || '';

  if (path.startsWith('/api/shopify/approval-listings/')) {
    return { anyPage: ['listings'] };
  }

  if (path.startsWith('/api/shopify/')) {
    return { anyPage: ['shopify'] };
  }

  if (path.startsWith('/api/ebay/approval-listings/')) {
    return { anyPage: ['listings'] };
  }

  if (path.startsWith('/api/ebay/')) {
    return { anyPage: ['ebay'] };
  }

  if (path.startsWith('/api/jotform/')) {
    return { anyPage: ['jotform'] };
  }

  if (
    path.startsWith('/api/airtable/configured-') || path.startsWith('/api/airtable/configured-records/')
    || path.startsWith('/api/records/configured-') || path.startsWith('/api/records/configured-records/')
  ) {
    return resolveAirtableRequirement(event);
  }

  // Quote Requests, the item page and the forms after it all show what the seller sent.
  if (path.startsWith('/api/records/request-documents/')) {
    return { anyPage: [...WORKFLOW_ACCESS_PAGES, 'jotform', 'listings'] };
  }

  if (path === '/api/airtable/listings' || path === '/api/records/listings') {
    return { anyPage: ['inventory'] };
  }

  if (path === '/api/assistant/insights') {
    return { roles: ['admin', 'owner', 'developer'] };
  }

  // Any signed-in user; the assistant scopes its own data by role.
  if (path.startsWith('/api/assistant/')) {
    return {};
  }

  if (path.startsWith('/api/ai/')) {
    return { anyPage: ['imagelab'] };
  }

  if (path.startsWith('/api/gmail/')) {
    return { adminOnly: true, anyPage: ['users'] };
  }

  if (path.startsWith('/api/hifishark/')) {
    return { anyPage: ['market'] };
  }

  // The CRM is developers-only while it is being tested (see DEVELOPER_ONLY_PAGES in appPages.ts).
  if (path.startsWith('/api/dashboard/crm/')) {
    return { roles: ['developer'] };
  }

  // Seller contact details are personal data: full-access roles only.
  if (path.startsWith('/api/dashboard/')) {
    return { adminOnly: true };
  }

  if (path.startsWith('/api/issues')) {
    return { anyPage: ['issues'] };
  }

  // The Marketing pages share the SEO permission in the app (src/app/sectionPaths.ts).
  if (path.startsWith('/api/seo/') || path.startsWith('/api/marketing/')) {
    return { anyPage: ['seo', 'seo-stereobuyers'] };
  }

  if (path.startsWith('/api/analytics/')) {
    return {};
  }

  return {};
}

export async function requireRouteAccess(
  event: APIGatewayProxyEventV2,
  override?: RouteAccessRequirement,
): Promise<AuthenticatedUser> {
  const sessionToken = readSessionTokenFromEvent(event) || '';
  const user = await resolveSession(sessionToken);
  requireSessionCsrf(event, sessionToken);
  const requirement = override ?? resolveRouteAccessRequirement(event);

  if (requirement.adminOnly) {
    requireAdmin(user);
  }

  if (requirement.roles && !requirement.roles.includes(user.role)) {
    throw new HttpError(403, 'Your role cannot view this data.', {
      service: 'auth',
      code: 'AUTH_ROLE_FORBIDDEN',
      retryable: false,
    });
  }

  if (requirement.anyPage && requirement.anyPage.length > 0) {
    requireAnyAllowedPage(user, requirement.anyPage);
  }

  return user;
}

export function requireWebhookSecret(providedSecret: string | undefined, secretName: string, service: string, code: string): void {
  const expectedSecret = requireSecret(secretName);
  const normalizedProvided = providedSecret?.trim() || '';

  if (!normalizedProvided || normalizedProvided !== expectedSecret) {
    throw new HttpError(403, 'Invalid webhook secret.', {
      service,
      code,
      retryable: false,
    });
  }
}

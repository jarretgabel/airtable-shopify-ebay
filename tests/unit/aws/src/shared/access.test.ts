import test from 'node:test';
import assert from 'node:assert/strict';
import type { APIGatewayProxyEventV2 } from 'aws-lambda';
import { resolveRouteAccessRequirement } from '../../../../../aws/src/shared/access.js';

function createEvent(overrides: Partial<APIGatewayProxyEventV2> = {}): APIGatewayProxyEventV2 {
  return {
    version: '2.0',
    routeKey: '$default',
    rawPath: '/',
    rawQueryString: '',
    headers: {},
    requestContext: {
      accountId: 'test',
      apiId: 'test',
      domainName: 'localhost',
      domainPrefix: 'localhost',
      http: {
        method: 'GET',
        path: '/',
        protocol: 'HTTP/1.1',
        sourceIp: '127.0.0.1',
        userAgent: 'test',
      },
      requestId: 'request',
      routeKey: '$default',
      stage: '$default',
      time: 'now',
      timeEpoch: 0,
    },
    isBase64Encoded: false,
    ...overrides,
  } as APIGatewayProxyEventV2;
}

test('Airtable users source routes are marked admin-only', () => {
  const readRequirement = resolveRouteAccessRequirement(createEvent({
    rawPath: '/api/airtable/configured-records',
    queryStringParameters: { source: 'users' },
  }));
  const writeRequirement = resolveRouteAccessRequirement(createEvent({
    rawPath: '/api/airtable/configured-records/users',
    pathParameters: { source: 'users' },
  }));

  assert.equal(readRequirement.adminOnly, true);
  assert.deepEqual(readRequirement.anyPage, ['users']);
  assert.equal(writeRequirement.adminOnly, true);
  assert.deepEqual(writeRequirement.anyPage, ['users']);
});

test('Airtable user-guide routes are marked full-access only', () => {
  const readRequirement = resolveRouteAccessRequirement(createEvent({
    rawPath: '/api/airtable/configured-records',
    queryStringParameters: { source: 'user-guide' },
  }));
  const writeRequirement = resolveRouteAccessRequirement(createEvent({
    rawPath: '/api/airtable/configured-records/user-guide',
    pathParameters: { source: 'user-guide' },
  }));

  assert.equal(readRequirement.adminOnly, true);
  assert.deepEqual(readRequirement.anyPage, ['workflow-guide-editor']);
  assert.equal(writeRequirement.adminOnly, true);
  assert.deepEqual(writeRequirement.anyPage, ['workflow-guide-editor']);
});

test('non-user Airtable configured routes keep page-based access rules', () => {
  const inventoryRequirement = resolveRouteAccessRequirement(createEvent({
    rawPath: '/api/airtable/configured-records/inventory-directory',
    pathParameters: { source: 'inventory-directory' },
  }));
  const usedGearRequirement = resolveRouteAccessRequirement(createEvent({
    rawPath: '/api/airtable/configured-records/used-gear-workflow',
    pathParameters: { source: 'used-gear-workflow' },
  }));

  assert.equal(inventoryRequirement.adminOnly, undefined);
  assert.deepEqual(inventoryRequirement.anyPage, ['manual-intake', 'inventory', 'parking-lot', 'trash-review', 'testing-queue', 'photography-queue', 'testing', 'photos']);
  assert.equal(usedGearRequirement.adminOnly, undefined);
  assert.deepEqual(usedGearRequirement.anyPage, ['manual-intake', 'inventory', 'parking-lot', 'trash-review', 'testing-queue', 'photography-queue', 'testing', 'photos']);
});

test('Workflow Hub directory listing needs the Workflow Hub page', () => {
  const listRequirement = resolveRouteAccessRequirement(createEvent({
    rawPath: '/api/airtable/configured-records',
    queryStringParameters: { source: 'inventory-directory' },
  }));
  const recordRequirement = resolveRouteAccessRequirement(createEvent({
    rawPath: '/api/airtable/configured-records/inventory-directory/rec123',
    pathParameters: { source: 'inventory-directory', recordId: 'rec123' },
  }));

  assert.deepEqual(listRequirement.anyPage, ['inventory']);
  // Testing and Photos still open single records through this source.
  assert.ok(recordRequirement.anyPage?.includes('testing'));
  assert.ok(recordRequirement.anyPage?.includes('photos'));
});

test('airtable listings route uses inventory access', () => {
  const listingsRequirement = resolveRouteAccessRequirement(createEvent({
    rawPath: '/api/airtable/listings',
  }));

  assert.equal(listingsRequirement.adminOnly, undefined);
  assert.deepEqual(listingsRequirement.anyPage, ['inventory']);
});

test('the /api/records alias enforces the same access rules as /api/airtable', () => {
  const usersRequirement = resolveRouteAccessRequirement(createEvent({
    rawPath: '/api/records/configured-records',
    queryStringParameters: { source: 'users' },
  }));
  const listingsRequirement = resolveRouteAccessRequirement(createEvent({
    rawPath: '/api/records/listings',
  }));

  assert.equal(usersRequirement.adminOnly, true);
  assert.deepEqual(usersRequirement.anyPage, ['users']);
  assert.deepEqual(listingsRequirement.anyPage, ['inventory']);
});

test('utility routes keep their specific page requirements', () => {
  const imageLabRequirement = resolveRouteAccessRequirement(createEvent({
    rawPath: '/api/ai/generate-image',
  }));
  const hiFiSharkRequirement = resolveRouteAccessRequirement(createEvent({
    rawPath: '/api/hifishark/search',
  }));

  assert.equal(imageLabRequirement.adminOnly, undefined);
  assert.deepEqual(imageLabRequirement.anyPage, ['imagelab']);
  assert.equal(hiFiSharkRequirement.adminOnly, undefined);
  assert.deepEqual(hiFiSharkRequirement.anyPage, ['market']);
});

test('dashboard sellers summary is admin-only (contains personal data)', () => {
  const requirement = resolveRouteAccessRequirement(createEvent({ rawPath: '/api/dashboard/sellers-summary' }));
  assert.equal(requirement.adminOnly, true);
});

test('marketing routes follow the SEO pages permission', () => {
  for (const rawPath of ['/api/marketing/content', '/api/marketing/facts/pickup']) {
    const requirement = resolveRouteAccessRequirement(createEvent({ rawPath }));
    assert.deepEqual(requirement.anyPage, ['seo', 'seo-stereobuyers']);
  }
});

test('CRM routes are developers-only; the other dashboard and marketing routes are not', () => {
  for (const rawPath of ['/api/dashboard/crm/leads', '/api/dashboard/crm/contacts/c1/interactions', '/api/dashboard/crm/follow-ups/due']) {
    assert.deepEqual(resolveRouteAccessRequirement(createEvent({ rawPath })).roles, ['developer'], rawPath);
  }
  for (const rawPath of ['/api/dashboard/sellers-summary', '/api/marketing/content']) {
    assert.equal(resolveRouteAccessRequirement(createEvent({ rawPath })).roles, undefined, rawPath);
  }
});

test('request documents open for the pages that show a seller\'s request, not for everyone', () => {
  const { anyPage } = resolveRouteAccessRequirement(createEvent({ rawPath: '/api/records/request-documents/rec1' }));
  for (const page of ['jotform', 'inventory', 'manual-intake', 'listings'] as const) assert.ok(anyPage?.includes(page), page);
  assert.ok(!anyPage?.includes('shopify'));
});

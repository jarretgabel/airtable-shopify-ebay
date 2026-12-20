import test from 'node:test';
import assert from 'node:assert/strict';
import type { APIGatewayProxyEventV2 } from 'aws-lambda';
import { createListHandler } from '../../../../../../aws/src/handlers/airtable/getConfiguredRecords.js';
import { createGetHandler } from '../../../../../../aws/src/handlers/airtable/getConfiguredRecord.js';
import { createCreateHandler, createUpdateHandler } from '../../../../../../aws/src/handlers/airtable/upsertConfiguredRecord.js';
import { createDeleteHandler } from '../../../../../../aws/src/handlers/airtable/deleteConfiguredRecord.js';
import { createListingsHandler } from '../../../../../../aws/src/handlers/airtable/getListings.js';
import { FINANCE_ONLY_ITEM_FIELDS } from '../../../../../../aws/src/shared/contracts/financeOnlyItemFields.js';
import type { AuthenticatedUser } from '../../../../../../aws/src/shared/access.js';
import type { UserRole } from '../../../../../../aws/src/shared/appPages.js';
import type { ListingStore } from '../../../../../../aws/src/store/listingStore.js';

const RESTRICTED_ROLES: UserRole[] = ['tester', 'photographer'];
const FULL_ACCESS_ROLES: UserRole[] = ['admin', 'owner', 'developer'];
const ITEM_SOURCES = ['used-gear-workflow', 'inventory-directory'] as const;

const HIDDEN_FIELDS: Record<string, unknown> = {
  Cost: 450,
  'Purchase Price': 450,
  'Acquired From': 'Pat Seller',
  'Original Owner': 'Pat Seller',
  'Seller Email': 'pat@example.com',
  'Seller Phone': '555-0100',
  'Seller Zip Code': '10001',
  'Seller Location': 'New York, NY',
};
const VISIBLE_FIELDS: Record<string, unknown> = { SKU: '11759', Make: 'McIntosh', Model: 'MC275', 'Workflow Status': 'Testing In Progress' };

function itemRecord(id = 'recItem000000001') {
  return { id, createdTime: '2026-12-01T00:00:00.000Z', fields: { ...VISIBLE_FIELDS, ...HIDDEN_FIELDS } };
}

function userWithRole(role: UserRole): AuthenticatedUser {
  return {
    userId: `u-${role}`, airtableRecordId: `rec-${role}`, name: `${role} user`, email: `${role}@example.com`,
    mustChangePassword: false, role, allowedPages: ['inventory', 'testing', 'photos'],
  } as AuthenticatedUser;
}

function accessAs(role: UserRole) {
  return async () => userWithRole(role);
}

function createEvent(overrides: Partial<APIGatewayProxyEventV2>): APIGatewayProxyEventV2 {
  return {
    version: '2.0',
    routeKey: '$default',
    rawPath: '/api/airtable/configured-records',
    rawQueryString: '',
    headers: { origin: 'http://localhost:3000' },
    requestContext: { http: { method: 'GET', path: '/api/airtable/configured-records' } },
    isBase64Encoded: false,
    ...overrides,
  } as unknown as APIGatewayProxyEventV2;
}

function body(response: unknown): unknown {
  return JSON.parse((response as { body?: string }).body || 'null');
}

function assertHidden(fields: Record<string, unknown>, label: string) {
  for (const name of FINANCE_ONLY_ITEM_FIELDS) assert.equal(name in fields, false, `${label}: ${name} must be stripped`);
  for (const [name, value] of Object.entries(VISIBLE_FIELDS)) assert.deepEqual(fields[name], value, `${label}: ${name} must stay`);
}

function assertKept(fields: Record<string, unknown>, label: string) {
  for (const [name, value] of Object.entries(HIDDEN_FIELDS)) assert.deepEqual(fields[name], value, `${label}: ${name} must stay`);
}

function listHandlerFor(role: UserRole) {
  const store = {
    getRecordsPage: async () => ({ records: [itemRecord()], total: 1 }),
  } as unknown as ListingStore;
  return createListHandler({
    requireRouteAccess: accessAs(role),
    getConfiguredRecords: async () => [itemRecord()],
    getListingStore: () => store,
  });
}

test('the shared list covers Cost, Purchase Price and seller contact including Original Owner', () => {
  assert.deepEqual([...FINANCE_ONLY_ITEM_FIELDS].sort(), Object.keys(HIDDEN_FIELDS).sort());
});

test('list route (plain and paged, as the grid uses) strips hidden fields for testers and photographers', async () => {
  for (const role of RESTRICTED_ROLES) {
    for (const source of ITEM_SOURCES) {
      for (const query of [{ source }, { source, offset: '0' }]) {
        const response = await listHandlerFor(role)(createEvent({ queryStringParameters: query }));
        assert.equal((response as { statusCode: number }).statusCode, 200);
        const records = body(response) as Array<{ fields: Record<string, unknown> }>;
        assert.equal(records.length, 1);
        assertHidden(records[0].fields, `${role} list ${JSON.stringify(query)}`);
      }
    }
  }
});

test('list route keeps hidden fields for full-access roles', async () => {
  for (const role of FULL_ACCESS_ROLES) {
    for (const query of [{ source: 'used-gear-workflow' }, { source: 'inventory-directory', offset: '0' }]) {
      const response = await listHandlerFor(role)(createEvent({ queryStringParameters: query }));
      const records = body(response) as Array<{ fields: Record<string, unknown> }>;
      assertKept(records[0].fields, `${role} list`);
    }
  }
});

test('list route refuses to sort, filter or search by a hidden field for testers and photographers', async () => {
  const queries = [
    { source: 'inventory-directory', sort: '-Cost' },
    { source: 'inventory-directory', filters: JSON.stringify({ 'Seller Email': 'pat@example.com' }) },
    { source: 'used-gear-workflow', search: 'pat', searchFields: 'SKU,Original Owner' },
  ];
  for (const role of RESTRICTED_ROLES) {
    for (const query of queries) {
      const response = await listHandlerFor(role)(createEvent({ queryStringParameters: query }));
      assert.equal((response as { statusCode: number }).statusCode, 403, `${role} ${JSON.stringify(query)}`);
    }
  }
  const allowed = await listHandlerFor('admin')(createEvent({ queryStringParameters: queries[0] }));
  assert.equal((allowed as { statusCode: number }).statusCode, 200);
});

test('detail route strips hidden fields for testers and photographers and keeps them for admin', async () => {
  for (const role of [...RESTRICTED_ROLES, 'admin' as const]) {
    for (const source of ITEM_SOURCES) {
      const handler = createGetHandler({ requireRouteAccess: accessAs(role), getConfiguredRecord: async () => itemRecord() });
      const response = await handler(createEvent({ pathParameters: { source, recordId: 'recItem000000001' } }));
      assert.equal((response as { statusCode: number }).statusCode, 200);
      const { fields } = body(response) as { fields: Record<string, unknown> };
      if (role === 'admin') assertKept(fields, `admin detail ${source}`);
      else assertHidden(fields, `${role} detail ${source}`);
    }
  }
});

test('saves from testers and photographers never write hidden fields, and the response omits them', async () => {
  for (const role of RESTRICTED_ROLES) {
    let written: Record<string, unknown> = {};
    const update = createUpdateHandler({
      requireRouteAccess: accessAs(role),
      updateConfiguredRecord: async (_source, _id, fields) => { written = fields; return itemRecord(); },
    });
    const response = await update(createEvent({
      requestContext: { http: { method: 'PATCH', path: '/x' } } as APIGatewayProxyEventV2['requestContext'],
      pathParameters: { source: 'used-gear-workflow', recordId: 'recItem000000001' },
      body: JSON.stringify({ fields: { 'Testing Notes': 'Works', Cost: null, 'Acquired From': '', 'Original Owner': null } }),
    }));
    assert.equal((response as { statusCode: number }).statusCode, 200);
    assert.deepEqual(written, { 'Testing Notes': 'Works' }, `${role} update payload`);
    assertHidden((body(response) as { fields: Record<string, unknown> }).fields, `${role} update response`);

    let created: Record<string, unknown> = {};
    const create = createCreateHandler({
      requireRouteAccess: accessAs(role),
      createConfiguredRecord: async (_source, fields) => { created = fields; return itemRecord(); },
    });
    const createResponse = await create(createEvent({
      pathParameters: { source: 'inventory-directory' },
      body: JSON.stringify({ fields: { SKU: '11760', Cost: 100, 'Seller Email': 'x@example.com' } }),
    }));
    assert.deepEqual(created, { SKU: '11760' }, `${role} create payload`);
    assertHidden((body(createResponse) as { fields: Record<string, unknown> }).fields, `${role} create response`);
  }
});

test('saves from admin still write and return hidden fields', async () => {
  let written: Record<string, unknown> = {};
  const update = createUpdateHandler({
    requireRouteAccess: accessAs('admin'),
    updateConfiguredRecord: async (_source, _id, fields) => { written = fields; return itemRecord(); },
  });
  const response = await update(createEvent({
    pathParameters: { source: 'used-gear-workflow', recordId: 'recItem000000001' },
    body: JSON.stringify({ fields: { Cost: 500, 'Original Owner': 'Pat Seller' } }),
  }));
  assert.deepEqual(written, { Cost: 500, 'Original Owner': 'Pat Seller' });
  assertKept((body(response) as { fields: Record<string, unknown> }).fields, 'admin update response');
});

test('legacy listings route strips hidden fields for testers and photographers and keeps them for admin', async () => {
  const previous = process.env.ALLOWED_AIRTABLE_TABLE_NAME;
  process.env.ALLOWED_AIRTABLE_TABLE_NAME = 'tblLegacy';
  try {
    for (const role of [...RESTRICTED_ROLES, 'admin' as const]) {
      const handler = createListingsHandler({ requireRouteAccess: accessAs(role), readBackfilledTable: async () => [itemRecord()] });
      const response = await handler(createEvent({ rawPath: '/api/airtable/listings', queryStringParameters: { tableName: 'tblLegacy' } }));
      assert.equal((response as { statusCode: number }).statusCode, 200);
      const [record] = body(response) as Array<{ fields: Record<string, unknown> }>;
      if (role === 'admin') assertKept(record.fields, 'admin listings');
      else assertHidden(record.fields, `${role} listings`);
    }
  } finally {
    if (previous === undefined) delete process.env.ALLOWED_AIRTABLE_TABLE_NAME;
    else process.env.ALLOWED_AIRTABLE_TABLE_NAME = previous;
  }
});

test('testers and photographers cannot delete workflow items; full-access roles can', async () => {
  for (const role of [...RESTRICTED_ROLES, ...FULL_ACCESS_ROLES]) {
    for (const source of ITEM_SOURCES) {
      let deleted = false;
      const handler = createDeleteHandler({ requireRouteAccess: accessAs(role), deleteConfiguredRecord: async () => { deleted = true; } });
      const response = await handler(createEvent({ pathParameters: { source, recordId: 'recItem000000001' } }));
      const allowed = FULL_ACCESS_ROLES.includes(role);
      assert.equal((response as { statusCode: number }).statusCode, allowed ? 200 : 403, `${role} delete ${source}`);
      assert.equal(deleted, allowed, `${role} delete ${source} reached the store`);
    }
  }
});

import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { requireRouteAccess } from '../../shared/access.js';
import { getStatusCode, toApiErrorBody } from '../../shared/errors.js';
import { getOptionalQueryParam, getRequestOrigin, jsonError, jsonOk, requireQueryParam } from '../../shared/http.js';
import { logError, logInfo } from '../../shared/logging.js';
import { getPostgresPool } from '../../db/pool.js';
import { createPostgresListingStore } from '../../store/postgresListingStore.js';
import { validateListingsRequest } from '../../providers/airtable/validation.js';
import { redactItemRecords } from './redactItemFields.js';

export interface GetListingsDependencies {
  requireRouteAccess?: typeof requireRouteAccess;
  readBackfilledTable?: typeof readBackfilledTable;
}

// This table has no source of its own: Postgres holds a one-time backfilled copy that nothing writes to, and the
// Views are not stored in Postgres, so the whole table is returned.
function readBackfilledTable(tableName: string) {
  const baseId = process.env.AIRTABLE_BASE_ID?.trim() || '';
  const store = createPostgresListingStore({ pool: getPostgresPool(), resolveTable: () => ({ baseId, tableId: tableName }) });
  return store.getRecords('inventory-directory');
}

export function createListingsHandler(dependencies: GetListingsDependencies = {}) {
  const requireAccess = dependencies.requireRouteAccess ?? requireRouteAccess;
  const readTable = dependencies.readBackfilledTable ?? readBackfilledTable;

  return async function getListingsHandler(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
    const origin = getRequestOrigin(event);
    try {
      const user = await requireAccess(event);
      const tableName = requireQueryParam(event, 'tableName', 'airtable', 'MISSING_TABLE_NAME');
      const view = getOptionalQueryParam(event, 'view');
      const request = validateListingsRequest({ tableName, view });
      // Same item fields as the Workflow Hub, so the same finance-only fields are stripped.
      const records = redactItemRecords(user.role, 'inventory-directory', await readTable(request.tableName));
      logInfo('Fetched Airtable listings', {
        tableName: request.tableName,
        view: request.view || '',
        count: records.length,
        backend: 'postgres',
      });
      return jsonOk(records, { origin });
    } catch (error) {
      logError('Failed to fetch Airtable listings', error, {
        tableName: event.queryStringParameters?.tableName || '',
        view: event.queryStringParameters?.view || '',
      });
      return jsonError(getStatusCode(error), toApiErrorBody('airtable', error, 'AIRTABLE_GET_LISTINGS_FAILED'), { origin });
    }
  };
}

export const handler = createListingsHandler();

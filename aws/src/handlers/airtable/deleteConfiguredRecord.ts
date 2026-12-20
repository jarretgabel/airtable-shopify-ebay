import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { requireRouteAccess } from '../../shared/access.js';
import { getStatusCode, HttpError, toApiErrorBody } from '../../shared/errors.js';
import { getRequestOrigin, jsonError, jsonOk, requirePathParam } from '../../shared/http.js';
import { logError, logInfo } from '../../shared/logging.js';
import { hasFullAccessRole } from '../../shared/appPages.js';
import { deleteConfiguredRecord, type AirtableConfiguredWriteSource } from '../../store/index.js';
import { isItemSource } from './redactItemFields.js';

export interface DeleteConfiguredRecordDependencies {
  requireRouteAccess?: typeof requireRouteAccess;
  deleteConfiguredRecord?: typeof deleteConfiguredRecord;
}

function validateWriteSource(value: string): AirtableConfiguredWriteSource {
  if (
    value === 'users'
    || value === 'inventory-directory'
    || value === 'used-gear-workflow'
    || value === 'approval-ebay'
    || value === 'approval-shopify'
    || value === 'approval-combined'
    || value === 'shopify-vendors'
  ) {
    return value;
  }

  throw new HttpError(400, 'Unsupported record write source', {
    service: 'airtable',
    code: 'AIRTABLE_SOURCE_NOT_ALLOWED',
    retryable: false,
  });
}

export function createDeleteHandler(dependencies: DeleteConfiguredRecordDependencies = {}) {
  const requireAccess = dependencies.requireRouteAccess ?? requireRouteAccess;
  const deleteRecord = dependencies.deleteConfiguredRecord ?? deleteConfiguredRecord;

  return async function deleteConfiguredRecordHandler(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
    const origin = getRequestOrigin(event);
    try {
      const user = await requireAccess(event);
      const source = validateWriteSource(requirePathParam(event, 'source', 'airtable', 'MISSING_SOURCE'));
      const recordId = requirePathParam(event, 'recordId', 'airtable', 'MISSING_RECORD_ID');
      // Permanently deleting an item (Trash review) is for full-access roles; testers and photographers cannot.
      if (isItemSource(source) && !hasFullAccessRole(user.role)) {
        throw new HttpError(403, 'A full-access role is required to delete items.', {
          service: 'auth',
          code: 'AUTH_ADMIN_REQUIRED',
          retryable: false,
        });
      }
      await deleteRecord(source, recordId);
      logInfo('Deleted Airtable configured record', { source, recordId });
      return jsonOk({ deleted: true }, { origin });
    } catch (error) {
      logError('Failed to delete Airtable configured record', error, {
        source: event.pathParameters?.source || '',
        recordId: event.pathParameters?.recordId || '',
      });
      return jsonError(getStatusCode(error), toApiErrorBody('airtable', error, 'AIRTABLE_DELETE_RECORD_FAILED'), { origin });
    }
  };
}

export const handler = createDeleteHandler();

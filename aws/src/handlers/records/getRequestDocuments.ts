import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { getPostgresPool } from '../../db/pool.js';
import { listRequestDocuments } from '../../db/requestDocuments.js';
import { getMediaStoreFromEnv } from '../../providers/media/mediaStore.js';
import { requireRouteAccess } from '../../shared/access.js';
import { getStatusCode, toApiErrorBody } from '../../shared/errors.js';
import { getRequestOrigin, jsonError, jsonOk, requirePathParam } from '../../shared/http.js';
import { logError } from '../../shared/logging.js';

export async function handler(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
  const origin = getRequestOrigin(event);
  try {
    await requireRouteAccess(event);
    const recordId = requirePathParam(event, 'recordId', 'records', 'MISSING_RECORD_ID');
    return jsonOk({ documents: await listRequestDocuments(getPostgresPool(), getMediaStoreFromEnv(), recordId) }, { origin });
  } catch (error) {
    logError('Failed to list request documents', error, { recordId: event.pathParameters?.recordId || '' });
    return jsonError(getStatusCode(error), toApiErrorBody('records', error, 'RECORDS_REQUEST_DOCUMENTS_FAILED'), { origin });
  }
}

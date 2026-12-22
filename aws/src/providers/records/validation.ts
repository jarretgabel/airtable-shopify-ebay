import { HttpError } from '../../shared/errors.js';
import { getOptionalSecret, requireSecret } from '../../shared/secrets.js';

export interface AirtableListingsRequest {
  tableName: string;
  view?: string;
}

function requireRecordsSecret(recordsName: string, airtableName: string): string {
  return getOptionalSecret(recordsName) ?? requireSecret(airtableName);
}

export function validateListingsRequest(input: AirtableListingsRequest): AirtableListingsRequest {
  const tableName = input.tableName.trim();
  const requestedView = input.view?.trim() || undefined;
  const allowedTableName = requireRecordsSecret('ALLOWED_RECORDS_TABLE_NAME', 'ALLOWED_AIRTABLE_TABLE_NAME');
  const allowedView = getOptionalSecret('ALLOWED_RECORDS_VIEW_ID') ?? getOptionalSecret('ALLOWED_AIRTABLE_VIEW_ID');

  if (tableName !== allowedTableName) {
    throw new HttpError(400, 'Unsupported tableName', {
      service: 'records',
      code: 'RECORDS_TABLE_NOT_ALLOWED',
      retryable: false,
    });
  }

  if (requestedView && allowedView && requestedView !== allowedView) {
    throw new HttpError(400, 'Unsupported view', {
      service: 'records',
      code: 'RECORDS_VIEW_NOT_ALLOWED',
      retryable: false,
    });
  }

  if (requestedView && !allowedView) {
    throw new HttpError(400, 'Unsupported view', {
      service: 'records',
      code: 'RECORDS_VIEW_NOT_ALLOWED',
      retryable: false,
    });
  }

  return {
    tableName,
    view: requestedView ?? allowedView,
  };
}
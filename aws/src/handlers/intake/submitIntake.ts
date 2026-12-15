import { createHash, timingSafeEqual } from 'node:crypto';
import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { buildSubmissionFromIntakeFields } from '../../providers/jotform/fieldSubmission.js';
import { createIngestJotFormFieldsSubmission } from '../../providers/jotform/workflowIngest.js';
import { getStatusCode, HttpError, toApiErrorBody } from '../../shared/errors.js';
import { getRequestOrigin, jsonError, jsonOk, requireJsonBody } from '../../shared/http.js';
import { logError, logInfo } from '../../shared/logging.js';
import { getOptionalSecret } from '../../shared/secrets.js';

function readHeader(event: APIGatewayProxyEventV2, name: string): string {
  const match = Object.entries(event.headers || {}).find(([key]) => key.toLowerCase() === name);
  return match?.[1]?.trim() || '';
}

function readProvidedKey(event: APIGatewayProxyEventV2): string {
  const headerKey = readHeader(event, 'x-intake-api-key');
  if (headerKey) {
    return headerKey;
  }

  const authorization = readHeader(event, 'authorization');
  return authorization.toLowerCase().startsWith('bearer ') ? authorization.slice(7).trim() : '';
}

function keysMatch(provided: string, expected: string): boolean {
  // Hash first so the comparison is constant-time regardless of length.
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(provided), digest(expected));
}

// The key is never accepted in the query string, so it can't end up in access logs.
export function requireIntakeApiKey(event: APIGatewayProxyEventV2): void {
  const expected = getOptionalSecret('INTAKE_API_KEY');
  if (!expected) {
    throw new HttpError(503, 'The intake API is not configured.', {
      service: 'intake',
      code: 'INTAKE_API_NOT_CONFIGURED',
      retryable: false,
    });
  }

  const provided = readProvidedKey(event);
  if (!provided || !keysMatch(provided, expected)) {
    throw new HttpError(403, 'Invalid intake API key.', {
      service: 'intake',
      code: 'INTAKE_API_FORBIDDEN',
      retryable: false,
    });
  }
}

interface SubmitIntakeDependencies {
  requireIntakeApiKey?: typeof requireIntakeApiKey;
  ingestFieldsSubmission?: ReturnType<typeof createIngestJotFormFieldsSubmission>;
}

export function createHandler(dependencies: SubmitIntakeDependencies = {}) {
  const requireKey = dependencies.requireIntakeApiKey ?? requireIntakeApiKey;
  const ingest = dependencies.ingestFieldsSubmission ?? createIngestJotFormFieldsSubmission();

  return async function submitIntakeHandler(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
    const origin = getRequestOrigin(event);
    try {
      requireKey(event);
      const body = requireJsonBody<unknown>(event, 'intake', 'INTAKE_INVALID_JSON');
      const { submission, ignoredFields } = buildSubmissionFromIntakeFields(body);
      const result = await ingest(submission);
      // Seller details are personal data; log ids and counts only.
      logInfo('Ingested intake API submission into workflow', {
        formId: result.formId,
        submissionId: result.submissionId,
        itemCount: result.items.length,
        ignoredFieldCount: ignoredFields.length,
      });
      return jsonOk({ ...result, ignoredFields }, { origin });
    } catch (error) {
      logError('Failed to ingest intake API submission', error);
      return jsonError(getStatusCode(error), toApiErrorBody('intake', error, 'INTAKE_SUBMISSION_FAILED'), { origin });
    }
  };
}

export async function handler(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
  return createHandler()(event);
}

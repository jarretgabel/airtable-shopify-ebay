import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { buildSubmissionFromIntakeFields } from '../../providers/jotform/fieldSubmission.js';
import { mapJotFormSubmissionToWorkflowItems } from '../../providers/jotform/workflowIngestMapper.js';
import { createIngestJotFormFieldsSubmission } from '../../providers/jotform/workflowIngest.js';
import { requireRouteAccess } from '../../shared/access.js';
import { getStatusCode, toApiErrorBody } from '../../shared/errors.js';
import { getRequestOrigin, jsonError, jsonOk, requireJsonBody } from '../../shared/http.js';
import { logError, logInfo } from '../../shared/logging.js';

// Developer test route for the intake API. Signed-in developers send the same body as
// POST /api/intake/submissions; the session replaces the API key so no key reaches the browser.
// With dryRun the mapped fields come back without saving.

interface TestIntakeDependencies {
  requireRouteAccess?: typeof requireRouteAccess;
  ingestFieldsSubmission?: ReturnType<typeof createIngestJotFormFieldsSubmission>;
}

function readDryRun(body: unknown): boolean {
  return Boolean(body && typeof body === 'object' && (body as { dryRun?: unknown }).dryRun === true);
}

export function createHandler(dependencies: TestIntakeDependencies = {}) {
  const requireAccess = dependencies.requireRouteAccess ?? requireRouteAccess;
  const ingest = dependencies.ingestFieldsSubmission ?? createIngestJotFormFieldsSubmission();

  return async function testIntakeHandler(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
    const origin = getRequestOrigin(event);
    try {
      const user = await requireAccess(event, { roles: ['developer'] });
      const body = requireJsonBody<unknown>(event, 'intake', 'INTAKE_INVALID_JSON');
      const dryRun = readDryRun(body);
      const { submission, ignoredFields } = buildSubmissionFromIntakeFields(body);
      const preview = mapJotFormSubmissionToWorkflowItems(submission).map((item) => ({
        submissionId: item.submissionId,
        airtableFields: item.airtableFields,
        imageUrls: item.imageUrls,
      }));

      const base = { dryRun, formId: submission.form_id, submissionId: submission.id, ignoredFields, preview };
      if (dryRun) {
        return jsonOk({ ...base, items: [] }, { origin });
      }

      const result = await ingest(submission);
      logInfo('Developer intake API test saved to workflow', {
        userId: user.userId,
        submissionId: result.submissionId,
        itemCount: result.items.length,
      });
      return jsonOk({ ...base, items: result.items }, { origin });
    } catch (error) {
      logError('Developer intake API test failed', error);
      return jsonError(getStatusCode(error), toApiErrorBody('intake', error, 'INTAKE_TEST_FAILED'), { origin });
    }
  };
}

export async function handler(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
  return createHandler()(event);
}

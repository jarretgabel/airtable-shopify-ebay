import test from 'node:test';
import assert from 'node:assert/strict';
import type { APIGatewayProxyEventV2 } from 'aws-lambda';
import { createHandler } from '../../../../../../aws/src/handlers/intake/testIntake.js';
import { HttpError } from '../../../../../../aws/src/shared/errors.js';

function createEvent(body: unknown): APIGatewayProxyEventV2 {
  return {
    rawPath: '/api/intake/test-submissions',
    headers: { 'content-type': 'application/json' },
    requestContext: { http: { method: 'POST', path: '/api/intake/test-submissions' } },
    body: JSON.stringify(body),
    isBase64Encoded: false,
  } as unknown as APIGatewayProxyEventV2;
}

const developer = async () => ({
  userId: 'u1', airtableRecordId: 'rec-u1', name: 'Dev', email: 'dev@example.com', mustChangePassword: false, role: 'developer' as const, allowedPages: ['dashboard'],
});

function parse(response: unknown): { statusCode: number; body: Record<string, unknown> } {
  const { statusCode, body } = response as { statusCode: number; body: string };
  return { statusCode, body: JSON.parse(body) };
}

test('intake test route requires the developer role', async () => {
  const overrides: unknown[] = [];
  const handler = createHandler({
    requireRouteAccess: async (_event, override) => {
      overrides.push(override);
      throw new HttpError(403, 'Your role cannot view this data.', { service: 'auth', code: 'AUTH_ROLE_FORBIDDEN', retryable: false });
    },
  });

  const { statusCode } = parse(await handler(createEvent({ dryRun: true, fields: { brand243: 'NAD' } })));
  assert.equal(statusCode, 403);
  assert.deepEqual(overrides, [{ roles: ['developer'] }]);
});

test('dry run returns the mapped workflow fields without saving', async () => {
  let saved = false;
  const handler = createHandler({
    requireRouteAccess: developer,
    ingestFieldsSubmission: async () => {
      saved = true;
      return { formId: '', submissionId: '', items: [] };
    },
  });

  const { statusCode, body } = parse(await handler(createEvent({ dryRun: true, submissionId: 'abc12345', fields: { brand243: 'NAD', model244: '3020', extra: 1 } })));
  assert.equal(statusCode, 200);
  assert.equal(saved, false);
  assert.equal(body.dryRun, true);
  assert.equal(body.submissionId, 'api-abc12345');
  assert.deepEqual(body.ignoredFields, ['extra']);
  const preview = body.preview as Array<{ airtableFields: Record<string, unknown> }>;
  assert.equal(preview[0].airtableFields.Make, 'NAD');
  assert.equal(preview[0].airtableFields['JotForm Submission ID'], 'api-abc12345-slot1');
});

test('save runs the shared ingest and returns its results', async () => {
  const handler = createHandler({
    requireRouteAccess: developer,
    ingestFieldsSubmission: async (submission) => ({
      formId: submission.form_id,
      submissionId: submission.id,
      items: [{ recordId: 'rec-1', submissionId: `${submission.id}-slot1`, action: 'created', imageCount: 0 }],
    }),
  });

  const { statusCode, body } = parse(await handler(createEvent({ submissionId: 'abc12345', fields: { brand243: 'NAD' } })));
  assert.equal(statusCode, 200);
  assert.equal(body.dryRun, false);
  assert.deepEqual((body.items as Array<{ action: string }>).map((item) => item.action), ['created']);
});

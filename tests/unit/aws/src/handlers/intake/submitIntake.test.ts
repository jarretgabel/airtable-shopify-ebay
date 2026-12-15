import test from 'node:test';
import assert from 'node:assert/strict';
import type { APIGatewayProxyEventV2 } from 'aws-lambda';
import { createHandler, requireIntakeApiKey } from '../../../../../../aws/src/handlers/intake/submitIntake.js';
import { HttpError } from '../../../../../../aws/src/shared/errors.js';

function createEvent(body: string | undefined, headers: Record<string, string> = {}): APIGatewayProxyEventV2 {
  return {
    version: '2.0',
    routeKey: 'POST /api/intake/submissions',
    rawPath: '/api/intake/submissions',
    rawQueryString: '',
    headers: { 'content-type': 'application/json', ...headers },
    requestContext: { http: { method: 'POST', path: '/api/intake/submissions' } },
    body,
    isBase64Encoded: false,
  } as unknown as APIGatewayProxyEventV2;
}

function withIntakeKey<T>(value: string | undefined, run: () => T): T {
  const previous = process.env.INTAKE_API_KEY;
  if (value === undefined) delete process.env.INTAKE_API_KEY;
  else process.env.INTAKE_API_KEY = value;
  try {
    return run();
  } finally {
    if (previous === undefined) delete process.env.INTAKE_API_KEY;
    else process.env.INTAKE_API_KEY = previous;
  }
}

const expectHttp = (status: number, code: string) => (error: unknown) => (
  error instanceof HttpError && error.statusCode === status && error.code === code
);

test('intake API key: off when unset, rejects wrong keys, accepts header or bearer', () => {
  withIntakeKey(undefined, () => {
    assert.throws(() => requireIntakeApiKey(createEvent('{}', { 'x-intake-api-key': 'k' })), expectHttp(503, 'INTAKE_API_NOT_CONFIGURED'));
  });
  withIntakeKey('secret-key', () => {
    assert.throws(() => requireIntakeApiKey(createEvent('{}')), expectHttp(403, 'INTAKE_API_FORBIDDEN'));
    assert.throws(() => requireIntakeApiKey(createEvent('{}', { 'X-Intake-Api-Key': 'wrong' })), expectHttp(403, 'INTAKE_API_FORBIDDEN'));
    assert.doesNotThrow(() => requireIntakeApiKey(createEvent('{}', { 'X-Intake-Api-Key': 'secret-key' })));
    assert.doesNotThrow(() => requireIntakeApiKey(createEvent('{}', { Authorization: 'Bearer secret-key' })));
  });
});

test('intake handler maps posted fields and returns the ingest result with ignored fields', async () => {
  const handler = createHandler({
    requireIntakeApiKey: () => undefined,
    ingestFieldsSubmission: async (submission) => ({
      formId: submission.form_id,
      submissionId: submission.id,
      items: [{ recordId: 'rec-1', submissionId: `${submission.id}-slot1`, action: 'created', imageCount: 0 }],
    }),
  });

  const response = await handler(createEvent(JSON.stringify({
    submissionId: 'abc12345',
    fields: { brand243: 'McIntosh', model244: 'MC275', extra: 'x' },
  })));

  assert.equal(typeof response === 'object' && response.statusCode, 200);
  const body = JSON.parse((response as { body: string }).body);
  assert.equal(body.submissionId, 'api-abc12345');
  assert.equal(body.items[0].action, 'created');
  assert.deepEqual(body.ignoredFields, ['extra']);
});

test('intake handler returns 400 for invalid JSON and checks the key before parsing', async () => {
  let ingested = false;
  const ingestFieldsSubmission = async () => {
    ingested = true;
    return { formId: '', submissionId: '', items: [] };
  };

  const badJson = await createHandler({ requireIntakeApiKey: () => undefined, ingestFieldsSubmission })(createEvent('{nope'));
  assert.equal((badJson as { statusCode: number }).statusCode, 400);

  const forbidden = await withIntakeKey('secret-key', () => createHandler({ ingestFieldsSubmission })(createEvent('{nope')));
  assert.equal((forbidden as { statusCode: number }).statusCode, 403);
  assert.equal(ingested, false);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import type { APIGatewayProxyEventV2 } from 'aws-lambda';
import { createHandler } from '../../../../../../aws/src/handlers/intake/submitPublicIntake.js';
import { readClientIp } from '../../../../../../aws/src/handlers/intake/intakeRequest.js';
import type { JotFormSubmission } from '../../../../../../aws/src/providers/jotform/client.js';
import type { IntakeFileJobs, IntakePhotoJob } from '../../../../../../aws/src/providers/intake/photoArchive.js';
import type { MediaStore } from '../../../../../../aws/src/providers/media/mediaStore.js';
import { PDF, zipOf } from '../../documentFixtures.js';
import type { PublicIntakeDecision } from '../../../../../../aws/src/providers/intake/publicRateLimits.js';

const NOW = 1_800_000_000_000;
const SECRET = 'origin-secret';
const ENV = {
  INTAKE_PUBLIC_ENABLED: 'true',
  INTAKE_PUBLIC_ORIGIN_SECRET: SECRET,
  INTAKE_PUBLIC_ALLOWED_ORIGINS: 'https://www.stereobuyers.com,https://stereobuyers.com',
  INTAKE_PUBLIC_RATE_LIMITS: '',
};

function createEvent(body: unknown, headers: Record<string, string> = {}): APIGatewayProxyEventV2 {
  return {
    rawPath: '/api/intake/public-submissions',
    headers: {
      'content-type': 'application/json',
      origin: 'https://www.stereobuyers.com',
      'x-intake-origin-secret': SECRET,
      'cloudfront-viewer-address': '203.0.113.5:44321',
      ...headers,
    },
    requestContext: { http: { method: 'POST', path: '/api/intake/public-submissions', sourceIp: '10.0.0.1' } },
    body: typeof body === 'string' ? body : JSON.stringify(body),
    isBase64Encoded: false,
  } as unknown as APIGatewayProxyEventV2;
}

const validBody = (overrides: Record<string, unknown> = {}) => ({
  startedAt: NOW - 60_000,
  website: '',
  fields: { name: 'Pat Seller', email: 'pat@example.com', brand243: 'McIntosh', model244: 'MC275' },
  ...overrides,
});

const allowed: PublicIntakeDecision = { allowed: true, reason: null, alert: false };

function setup(options: { decision?: PublicIntakeDecision; ingestError?: Error; photoStore?: MediaStore | null; dispatchError?: Error } = {}) {
  const calls = {
    ingest: [] as Array<{ submission: JotFormSubmission; createOnly?: boolean }>,
    limits: [] as Array<{ ip: string; email?: string }>,
    alerts: [] as number[],
    photoJobs: [] as IntakePhotoJob[],
    documentJobs: [] as Array<IntakeFileJobs['documents']>,
  };
  const handler = createHandler({
    now: () => NOW,
    checkAndRecord: async (identity) => {
      calls.limits.push(identity);
      return options.decision ?? allowed;
    },
    ingestFieldsSubmission: async (submission, saveOptions) => {
      calls.ingest.push({ submission, createOnly: saveOptions?.createOnly });
      if (options.ingestError) throw options.ingestError;
      return { formId: submission.form_id, submissionId: submission.id, items: [1, 2].map((slot) => ({ recordId: slot === 1 ? 'rec-secret' : `rec-${slot}`, submissionId: `${submission.id}-slot${slot}`, action: 'created' as const, imageCount: 0 })) };
    },
    sendVolumeAlert: async (threshold) => {
      calls.alerts.push(threshold);
    },
    photoStore: options.photoStore ?? null,
    dispatchFiles: async ({ jobs, documents }) => {
      calls.photoJobs.push(...jobs);
      if (documents) calls.documentJobs.push(documents);
      if (options.dispatchError) throw options.dispatchError;
    },
  });
  return { handler, calls };
}

async function run(handler: ReturnType<typeof createHandler>, event: APIGatewayProxyEventV2, env: Record<string, string | undefined> = ENV) {
  const previous = Object.fromEntries(Object.keys(ENV).map((key) => [key, process.env[key]]));
  Object.keys(ENV).forEach((key) => {
    if (env[key] === undefined) delete process.env[key];
    else process.env[key] = env[key];
  });
  try {
    const response = await handler(event) as { statusCode: number; body: string; headers: Record<string, string> };
    return { status: response.statusCode, body: JSON.parse(response.body), headers: response.headers };
  } finally {
    Object.entries(previous).forEach(([key, value]) => {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    });
  }
}

test('accepts a valid submission create-only, with a server-generated id and no internal details', async () => {
  const { handler, calls } = setup();
  const { status, body, headers } = await run(handler, createEvent(validBody({ submissionId: 'client-chosen-id' })));
  assert.equal(status, 200);
  assert.equal(body.received, true);
  assert.match(body.reference, /^api-[0-9a-f-]{36}$/);
  assert.doesNotMatch(JSON.stringify(body), /rec-secret|client-chosen-id/);
  assert.equal(calls.ingest[0].createOnly, true);
  assert.equal(calls.ingest[0].submission.form_id, 'stereobuyers-web');
  assert.deepEqual(calls.limits[0], { ip: '203.0.113.5', email: 'pat@example.com' });
  assert.equal(headers['access-control-allow-origin'], undefined);
});

test('is off unless enabled and configured', async () => {
  const { handler, calls } = setup();
  for (const env of [{ ...ENV, INTAKE_PUBLIC_ENABLED: 'false' }, { ...ENV, INTAKE_PUBLIC_ORIGIN_SECRET: undefined }, { ...ENV, INTAKE_PUBLIC_ALLOWED_ORIGINS: undefined }]) {
    const { status, body } = await run(handler, createEvent(validBody()), env);
    assert.equal(status, 503);
    assert.equal(body.code, 'INTAKE_PUBLIC_DISABLED');
  }
  assert.equal(calls.ingest.length, 0);
});

test('rejects requests that skip CloudFront, come from other origins, or are too large', async () => {
  const { handler, calls } = setup();
  assert.equal((await run(handler, createEvent(validBody(), { 'x-intake-origin-secret': '' }))).body.code, 'INTAKE_PUBLIC_FORBIDDEN');
  assert.equal((await run(handler, createEvent(validBody(), { 'x-intake-origin-secret': 'wrong' }))).status, 403);
  assert.equal((await run(handler, createEvent(validBody(), { origin: 'https://evil.example.com' }))).body.code, 'INTAKE_PUBLIC_ORIGIN_FORBIDDEN');
  assert.equal((await run(handler, createEvent(validBody(), { origin: '' }))).status, 403);
  const big = validBody({ fields: { brand243: 'x'.repeat(70 * 1024) } });
  assert.equal((await run(handler, createEvent(big))).status, 413);
  assert.equal(calls.ingest.length + calls.limits.length, 0);
});

test('bot traps return a normal-looking success without saving or counting', async () => {
  const { handler, calls } = setup();
  for (const body of [validBody({ website: 'http://spam.example' }), validBody({ startedAt: NOW - 500 }), validBody({ startedAt: NOW - 2 * 86_400_000 })]) {
    const response = await run(handler, createEvent(body));
    assert.equal(response.status, 200);
    assert.equal(response.body.received, true);
  }
  assert.equal(calls.ingest.length + calls.limits.length, 0);
});

test('saves a request from a seller whose clock runs ahead of ours', async () => {
  const { handler, calls } = setup();
  const response = await run(handler, createEvent(validBody({ startedAt: NOW + 5 * 60_000 })));
  assert.equal(response.status, 200);
  assert.equal(calls.ingest.length, 1);
});

test('rejects malformed forms, photo URLs and empty submissions before counting them', async () => {
  const { handler, calls } = setup();
  assert.equal((await run(handler, createEvent(validBody({ startedAt: undefined })))).body.code, 'INTAKE_PUBLIC_INVALID_FORM');
  assert.equal((await run(handler, createEvent('{nope'))).status, 400);
  const withPhotos = validBody({ fields: { brand243: 'NAD', q249_pictures249: ['https://files.example.com/a.jpg'] } });
  assert.equal((await run(handler, createEvent(withPhotos))).body.code, 'INTAKE_PHOTOS_INVALID');
  assert.equal((await run(handler, createEvent(validBody({ fields: { email: 'pat@example.com' } })))).body.code, 'INTAKE_NO_ITEMS');
  assert.equal(calls.ingest.length + calls.limits.length, 0);
});

const PHOTO_1 = '11111111-1111-4111-8111-111111111111';
const PHOTO_2 = '22222222-2222-4222-8222-222222222222';
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
const photoStore = (files: Record<string, Buffer>) => ({ header: async (key: string) => files[key] ?? null, get: async (key: string) => files[key] ?? null }) as unknown as MediaStore;
const twoItems = (pictures: Record<string, unknown>) => validBody({ fields: { brand243: 'NAD', brand234: 'McIntosh', ...pictures } });

test('queues uploaded photos for the item they were added to', async () => {
  const { handler, calls } = setup({ photoStore: photoStore({ [`uploads/${PHOTO_1}`]: JPEG, [`uploads/${PHOTO_2}`]: JPEG }) });
  const { status, body } = await run(handler, createEvent(twoItems({ pictures240: [PHOTO_1, PHOTO_2] })));
  assert.equal(status, 200);
  assert.deepEqual(calls.photoJobs, [{ recordId: 'rec-2', uploadIds: [PHOTO_1, PHOTO_2] }]);
  assert.deepEqual(Object.keys(body).sort(), ['received', 'reference']);
  assert.doesNotMatch(JSON.stringify(calls.ingest[0].submission), /pictures/);
});

test('rejects photos that are missing, not images, repeated, or too many, before saving', async () => {
  const store = photoStore({ [`uploads/${PHOTO_1}`]: JPEG, [`uploads/${PHOTO_2}`]: Buffer.from('<html>') });
  const { handler, calls } = setup({ photoStore: store });
  const missing = '33333333-3333-4333-8333-333333333333';
  for (const [pictures, code] of [
    [{ pictures249: [missing] }, 'INTAKE_PHOTOS_MISSING'],
    [{ pictures249: [PHOTO_2] }, 'INTAKE_PHOTO_TYPE'],
    [{ pictures249: [PHOTO_1], pictures240: [PHOTO_1] }, 'INTAKE_PHOTOS_INVALID'],
    [{ pictures249: ['../secrets'] }, 'INTAKE_PHOTOS_INVALID'],
    [{ pictures249: Array(11).fill(PHOTO_1) }, 'INTAKE_PHOTOS_TOO_MANY'],
  ] as const) {
    const { status, body } = await run(handler, createEvent(twoItems(pictures)));
    assert.equal(status, 400);
    assert.equal(body.code, code);
  }
  assert.equal(calls.ingest.length + calls.limits.length + calls.photoJobs.length, 0);
});

test('queues documents once for the whole request, with or without photos', async () => {
  const { handler, calls } = setup({ photoStore: photoStore({ [`uploads/${PHOTO_1}`]: PDF }) });
  const { status, body } = await run(handler, createEvent({ ...twoItems({}), documents: [{ id: PHOTO_1, name: 'C:\\lists\\Gear\u202e list.pdf' }] }));
  assert.equal(status, 200);
  assert.deepEqual(calls.photoJobs, []);
  assert.deepEqual(calls.documentJobs, [{ submissionId: body.reference, documents: [{ id: PHOTO_1, name: 'Gear list.pdf' }] }]);
});

test('rejects documents that are missing, disguised, unsafe or repeated, before saving', async () => {
  const { handler, calls } = setup({ photoStore: photoStore({ [`uploads/${PHOTO_1}`]: JPEG, [`uploads/${PHOTO_2}`]: zipOf(['setup.exe']) }) });
  const missing = '33333333-3333-4333-8333-333333333333';
  for (const [documents, code] of [
    [[{ id: missing, name: 'a.pdf' }], 'INTAKE_DOCUMENTS_MISSING'],
    [[{ id: PHOTO_1, name: 'a.pdf' }], 'INTAKE_DOCUMENT_CONTENT'],
    [[{ id: PHOTO_2, name: 'a.zip' }], 'INTAKE_DOCUMENT_CONTENT'],
    [[{ id: PHOTO_1, name: 'a.exe' }], 'INTAKE_DOCUMENT_TYPE'],
    [[{ id: '../secrets', name: 'a.pdf' }], 'INTAKE_DOCUMENTS_INVALID'],
    [[{ id: PHOTO_1, name: 'a.pdf' }, { id: PHOTO_1, name: 'b.pdf' }], 'INTAKE_DOCUMENTS_INVALID'],
    [Array(6).fill({ id: PHOTO_1, name: 'a.pdf' }), 'INTAKE_DOCUMENTS_TOO_MANY'],
  ] as const) {
    const { status, body } = await run(handler, createEvent({ ...twoItems({}), documents }));
    assert.equal(status, 400);
    assert.equal(body.code, code);
  }
  assert.equal(calls.ingest.length + calls.limits.length + calls.documentJobs.length, 0);
});

test('photos are refused when storage is not set up, and a queueing failure still counts as received', async () => {
  const off = setup();
  assert.equal((await run(off.handler, createEvent(twoItems({ pictures249: [PHOTO_1] })))).body.code, 'INTAKE_PUBLIC_PICTURES_NOT_SUPPORTED');
  assert.equal(off.calls.ingest.length, 0);

  const failing = setup({ photoStore: photoStore({ [`uploads/${PHOTO_1}`]: JPEG }), dispatchError: new Error('throttled') });
  assert.equal((await run(failing.handler, createEvent(twoItems({ pictures249: [PHOTO_1] })))).status, 200);
  assert.equal(failing.calls.ingest.length, 1);
});

test('rate limits return friendly messages; a site-wide pause returns 503', async () => {
  const limited = setup({ decision: { allowed: false, reason: 'ip_hour', alert: false } });
  const rateLimited = await run(limited.handler, createEvent(validBody()));
  assert.equal(rateLimited.status, 429);
  assert.equal(rateLimited.body.code, 'INTAKE_RATE_LIMITED');
  assert.match(rateLimited.body.message, /call or email us/);
  assert.equal(limited.calls.ingest.length, 0);

  const paused = setup({ decision: { allowed: false, reason: 'site_paused', alert: false } });
  const busy = await run(paused.handler, createEvent(validBody()));
  assert.equal(busy.status, 503);
  assert.equal(busy.body.code, 'INTAKE_BUSY');
});

test('sends the volume alert once the threshold is crossed', async () => {
  const { handler, calls } = setup({ decision: { allowed: true, reason: null, alert: true } });
  assert.equal((await run(handler, createEvent(validBody()))).status, 200);
  assert.deepEqual(calls.alerts, [30]);
});

test('unexpected failures return a generic message without internal details', async () => {
  const { handler } = setup({ ingestError: new Error('connect ECONNREFUSED 10.1.2.3:5432') });
  const { status, body } = await run(handler, createEvent(validBody()));
  assert.equal(status, 500);
  assert.equal(body.code, 'INTAKE_PUBLIC_FAILED');
  assert.doesNotMatch(body.message, /ECONNREFUSED|10\.1/);
});

test('client IP comes from CloudFront, with fallbacks', () => {
  const event = (headers: Record<string, string>) => ({ headers, requestContext: { http: { sourceIp: '10.0.0.1' } } }) as unknown as APIGatewayProxyEventV2;
  assert.equal(readClientIp(event({ 'CloudFront-Viewer-Address': '2001:db8::1:443' })), '2001:db8::1');
  assert.equal(readClientIp(event({ 'x-forwarded-for': '198.51.100.7, 10.0.0.2' })), '198.51.100.7');
  assert.equal(readClientIp(event({})), '10.0.0.1');
});

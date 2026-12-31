import test from 'node:test';
import assert from 'node:assert/strict';
import type { APIGatewayProxyEventV2 } from 'aws-lambda';
import { createHandler } from '../../../../../../aws/src/handlers/intake/createPhotoUploads.js';
import type { MediaStore } from '../../../../../../aws/src/providers/media/mediaStore.js';

const NOW = 1_800_000_000_000;
const ENV = {
  INTAKE_PUBLIC_ENABLED: 'true',
  INTAKE_PUBLIC_ORIGIN_SECRET: 'origin-secret',
  INTAKE_PUBLIC_ALLOWED_ORIGINS: 'https://www.stereobuyers.com',
};
const photo = { type: 'image/jpeg', size: 1000 };

function createEvent(body: Record<string, unknown>, headers: Record<string, string> = {}): APIGatewayProxyEventV2 {
  return {
    headers: { origin: 'https://www.stereobuyers.com', 'x-intake-origin-secret': 'origin-secret', 'cloudfront-viewer-address': '203.0.113.5:44321', ...headers },
    body: JSON.stringify({ startedAt: NOW - 60_000, website: '', ...body }),
    isBase64Encoded: false,
  } as unknown as APIGatewayProxyEventV2;
}

function setup(store: MediaStore | null | undefined = undefined) {
  const signed: unknown[][] = [];
  const reserved: Array<[string, number]> = [];
  const fake = { signedPutUrl: async (...args: unknown[]) => { signed.push(args); return `https://bucket.example/${String(args[0])}`; } } as unknown as MediaStore;
  const handler = createHandler({
    now: () => NOW,
    store: store === undefined ? fake : store,
    reserve: async (ip, photos) => { reserved.push([ip, photos]); },
  });
  return { handler, signed, reserved };
}

async function run(handler: ReturnType<typeof createHandler>, event: APIGatewayProxyEventV2, env: Record<string, string> = ENV) {
  const previous = Object.keys(ENV).map((key) => [key, process.env[key]] as const);
  Object.assign(process.env, env);
  try {
    const response = await handler(event) as { statusCode: number; body: string };
    return { status: response.statusCode, body: JSON.parse(response.body) };
  } finally {
    previous.forEach(([key, value]) => { if (value === undefined) delete process.env[key]; else process.env[key] = value; });
  }
}

test('returns one link per photo, locked to its type and size', async () => {
  const { handler, signed, reserved } = setup();
  const { status, body } = await run(handler, createEvent({ photos: [photo, { type: 'image/heic', size: 2000 }] }));
  assert.equal(status, 200);
  assert.equal(body.uploads.length, 2);
  assert.equal(body.uploads[0].url, `https://bucket.example/uploads/${body.uploads[0].id}`);
  assert.deepEqual(signed.map((args) => [args[1], args[3]]), [['image/jpeg', 1000], ['image/heic', 2000]]);
  assert.deepEqual(reserved, [['203.0.113.5', 2]]);
});

test('refuses bad files, bots, outsiders and a switched-off route without handing out links', async () => {
  const { handler, signed, reserved } = setup();
  const cases: Array<[APIGatewayProxyEventV2, string]> = [
    [createEvent({ photos: [] }), 'INTAKE_PHOTOS_INVALID'],
    [createEvent({ photos: Array(41).fill(photo) }), 'INTAKE_PHOTOS_TOO_MANY'],
    [createEvent({ photos: [{ type: 'image/svg+xml', size: 10 }] }), 'INTAKE_PHOTO_TYPE'],
    [createEvent({ photos: [{ type: 'image/jpeg', size: 0 }] }), 'INTAKE_PHOTOS_INVALID'],
    [createEvent({ photos: [{ type: 'image/jpeg', size: 16 * 1024 * 1024 }] }), 'INTAKE_PHOTO_TOO_LARGE'],
    [createEvent({ photos: [photo], website: 'spam' }), 'INTAKE_PUBLIC_INVALID_FORM'],
    [createEvent({ photos: [photo] }, { 'x-intake-origin-secret': 'wrong' }), 'INTAKE_PUBLIC_FORBIDDEN'],
    [createEvent({ photos: [photo] }, { origin: 'https://evil.example' }), 'INTAKE_PUBLIC_ORIGIN_FORBIDDEN'],
  ];
  for (const [event, code] of cases) assert.equal((await run(handler, event)).body.code, code);
  assert.equal((await run(handler, createEvent({ photos: [photo] }), { ...ENV, INTAKE_PUBLIC_ENABLED: 'false' })).status, 503);
  assert.equal(signed.length + reserved.length, 0);
  assert.equal((await run(setup(null).handler, createEvent({ photos: [photo] }))).body.code, 'INTAKE_UPLOADS_UNAVAILABLE');
});

test('returns document links typed by file name, and counts them toward the upload limit', async () => {
  const { handler, signed, reserved } = setup();
  const { status, body } = await run(handler, createEvent({ photos: [photo], documents: [{ name: 'Gear.XLSX', type: 'application/octet-stream', size: 500 }] }));
  assert.equal(status, 200);
  assert.equal(body.uploads.length, 1);
  assert.equal(body.documentUploads[0].type, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  assert.deepEqual(signed.map((args) => args[3]), [1000, 500]);
  assert.deepEqual(reserved, [['203.0.113.5', 2]]);
  assert.deepEqual((await run(handler, createEvent({ documents: [{ name: 'a.pdf', size: 1 }] }))).body.uploads, []);
});

test('refuses documents of other types, over 15 MB, empty or too many', async () => {
  const { handler, signed, reserved } = setup();
  const file = (name: string, size = 10) => ({ name, size });
  for (const [documents, code] of [
    [[file('run.exe')], 'INTAKE_DOCUMENT_TYPE'],
    [[file('list.pdf.js')], 'INTAKE_DOCUMENT_TYPE'],
    [[{ size: 10 }], 'INTAKE_DOCUMENT_TYPE'],
    [[file('a.pdf', 0)], 'INTAKE_DOCUMENTS_INVALID'],
    [[file('a.zip', 15 * 1024 * 1024 + 1)], 'INTAKE_DOCUMENT_TOO_LARGE'],
    [Array(6).fill(file('a.pdf')), 'INTAKE_DOCUMENTS_TOO_MANY'],
    ['a.pdf', 'INTAKE_DOCUMENTS_INVALID'],
  ] as const) assert.equal((await run(handler, createEvent({ photos: [photo], documents }))).body.code, code);
  assert.equal(signed.length + reserved.length, 0);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import type { APIGatewayProxyEventV2 } from 'aws-lambda';
import { finishPhoto, startPhoto } from '../../../../../../aws/src/handlers/crm/recordPhotos.js';
import { handler as getMedia } from '../../../../../../aws/src/handlers/media/getMedia.js';
import type { MediaStore } from '../../../../../../aws/src/providers/media/mediaStore.js';

const LEAD = '11111111-1111-4111-8111-111111111111';
const media = (header: Buffer | null) => ({ signedPutUrl: async (key: string) => `https://s3.test/${key}`, header: async () => header }) as unknown as MediaStore;
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);

function fakeDb() {
  const writes: unknown[][] = [];
  return { writes, query: async (_sql: string, values: unknown[] = []) => { writes.push(values); return { rows: [] }; } };
}

test('a photo upload goes under its own lead, and only for photos up to 40 MB', async () => {
  const started = await startPhoto('lead', LEAD, { contentType: 'image/jpeg', sizeBytes: 10 }, media(null));
  assert.match(started.storageKey, new RegExp(`^crm/leads/${LEAD}/[0-9a-f-]+\\.jpg$`));
  await assert.rejects(startPhoto('lead', LEAD, { contentType: 'image/svg+xml', sizeBytes: 10 }, media(null)), /Only JPEG/);
  await assert.rejects(startPhoto('lead', LEAD, { contentType: 'image/png', sizeBytes: 41 * 1024 * 1024 }, media(null)), /40 MB/);
});

test('saving a photo checks that it arrived, is a photo, and belongs to the lead', async () => {
  const db = fakeDb();
  const body = { storageKey: `crm/leads/${LEAD}/a.jpg`, filename: 'amp.jpg', sizeBytes: 4 };
  await finishPhoto(db, 'lead', LEAD, body, 'ed@x.com', media(jpeg));
  assert.deepEqual(db.writes, [[LEAD, body.storageKey, 'amp.jpg', 'image/jpeg', 4, 'ed@x.com']]);
  await assert.rejects(finishPhoto(db, 'lead', LEAD, body, 'ed@x.com', media(null)), /did not upload/);
  await assert.rejects(finishPhoto(db, 'lead', LEAD, body, 'ed@x.com', media(Buffer.from('<html>'))), /did not upload/);
  await assert.rejects(finishPhoto(db, 'lead', LEAD, { ...body, storageKey: 'used-gear-workflow/a.jpg' }, 'ed@x.com', media(jpeg)), /another record/);
  await assert.rejects(finishPhoto(db, 'deal', LEAD, body, 'ed@x.com', media(jpeg)), /another record/);
  assert.equal(db.writes.length, 1);
});

test('the public media route refuses customer photos', async () => {
  const before = process.env.MEDIA_BUCKET;
  process.env.MEDIA_BUCKET = 'test-bucket';
  try {
    for (const key of [`crm/leads/${LEAD}/a.jpg`, `crm%2Fleads%2F${LEAD}%2Fa.jpg`]) {
      const response = await getMedia({ pathParameters: { key }, headers: {} } as unknown as APIGatewayProxyEventV2);
      assert.equal((response as { statusCode: number }).statusCode, 404);
    }
  } finally {
    if (before === undefined) delete process.env.MEDIA_BUCKET; else process.env.MEDIA_BUCKET = before;
  }
});

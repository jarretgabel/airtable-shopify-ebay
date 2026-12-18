import test from 'node:test';
import assert from 'node:assert/strict';
import {
  inspectConfiguredWorkflowImageMetadata,
  validateConfiguredWorkflowImageMetadata,
  validateWorkflowImageMetadataRecords,
} from '../../../../../../aws/src/providers/airtable/workflowImageMetadataValidation.js';

const MEDIA_PREFIX = 'used-gear-workflow/rec-images/images';
const mediaUrl = (name: string) => `https://app.example.com/api/media/${MEDIA_PREFIX}/${name}`;
const mediaKey = (name: string) => `${MEDIA_PREFIX}/${name}`;

test('validateWorkflowImageMetadataRecords retains supported image bytes and drops invalid formats', async () => {
  const jpegBytes = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
  const result = await validateWorkflowImageMetadataRecords(
    [
      { url: mediaUrl('valid.jpg'), filename: 'valid.jpg' },
      { url: mediaUrl('html-file.jpg'), filename: 'invalid.jpg' },
      { url: 'https://example.com/not-a-hosted-image.jpg', filename: 'external.jpg' },
    ],
    async (imageId) => ({
      bytes: imageId === mediaKey('valid.jpg') || imageId === mediaKey('attachment.jpg')
        ? jpegBytes
        : Buffer.from('<html>not an image</html>'),
      contentType: null,
    }),
    [mediaUrl('attachment.jpg')],
  );

  assert.equal(result.removedCount, 2);
  assert.deepEqual(result.validImageUrls, [mediaUrl('valid.jpg'), mediaUrl('attachment.jpg')]);
  assert.deepEqual(JSON.parse(result.metadataJson), [
    { url: mediaUrl('valid.jpg'), filename: 'valid.jpg' },
  ]);
});

test('validateWorkflowImageMetadataRecords propagates storage access failures without removing metadata', async () => {
  await assert.rejects(
    validateWorkflowImageMetadataRecords(
      [{ url: mediaUrl('private.jpg'), filename: 'private.jpg' }],
      async () => {
        throw new Error('Storage access unavailable');
      },
    ),
    /Storage access unavailable/,
  );
});

const mixedMetadata = [
  { url: mediaUrl('valid.jpg'), annotation: 'keep' },
  { url: mediaUrl('invalid.jpg'), includedInListing: true },
  { url: 'https://example.com/external.jpg' },
];

const getRecord = async () => ({
  id: 'rec-images',
  createdTime: '',
  fields: { 'Workflow Image Metadata JSON': JSON.stringify(mixedMetadata) },
});

const downloadFileHeader = async (imageId: string) => ({
  bytes: imageId === mediaKey('valid.jpg')
    ? Buffer.from([0xff, 0xd8, 0xff, 0xd9])
    : Buffer.from('<html>not an image</html>'),
  contentType: null,
});

test('inspection reports unsupported sources without writing or returning replacement metadata', async () => {
  let writes = 0;
  const result = await inspectConfiguredWorkflowImageMetadata('rec-images', {
    getRecord,
    downloadFileHeader,
    updateRecord: async () => {
      writes += 1;
      throw new Error('Inspection must never write');
    },
  });

  assert.deepEqual(result, {
    validImageUrls: [mixedMetadata[0].url],
    invalidImageUrls: [mixedMetadata[1].url, mixedMetadata[2].url],
  });
  assert.equal(writes, 0);
});

test('legacy validation still performs its explicit cleanup write', async () => {
  const writes: unknown[] = [];
  const result = await validateConfiguredWorkflowImageMetadata('rec-images', {
    getRecord,
    downloadFileHeader,
    updateRecord: async (_source, _id, fields) => {
      writes.push(fields);
      return { id: 'rec-images', fields, createdTime: '' };
    },
  });
  assert.equal(result.removedCount, 2);
  assert.deepEqual(writes, [{ 'Workflow Image Metadata JSON': JSON.stringify([mixedMetadata[0]]) }]);
});

test('inspection propagates access errors and malformed metadata without writing', async () => {
  const updateRecord = async () => {
    assert.fail('Inspection must never write');
  };
  await assert.rejects(inspectConfiguredWorkflowImageMetadata('rec-images', {
    getRecord,
    updateRecord,
    downloadFileHeader: async () => { throw new Error('Storage temporarily unavailable'); },
  }), /Storage temporarily unavailable/);
  await assert.rejects(inspectConfiguredWorkflowImageMetadata('rec-images', {
    getRecord: async () => ({ id: 'rec-images', createdTime: '', fields: { 'Workflow Image Metadata JSON': '{' } }),
    updateRecord,
  }), /not valid JSON/);
});

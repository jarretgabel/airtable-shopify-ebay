import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyListingPhotos, getUnfinishedListingPhotoReason } from '../../../../../aws/src/shared/workflowImages.js';

const s3 = (name: string) => `/api/media/used-gear-workflow/rec1/${name}`;
const image = (filename: string, sourceStage: string, extra: Record<string, unknown> = {}) => ({ url: s3(filename), filename, sourceStage, includedInListing: true, ...extra });
const meta = (...images: unknown[]) => JSON.stringify(images);

test('classifyListingPhotos puts each record in the report bucket', () => {
  const cases: Array<[unknown, string]> = [
    [undefined, 'no-images'],
    [meta({ url: 'https://example.com/a.jpg', filename: 'a.jpg', sourceStage: 'photos' }), 'no-s3-images'],
    [meta(image('intake-1.jpg', 'intake')), 'intake-only'],
    [meta(image('front.jpg', 'photos', { includedInListing: false })), 'none-included'],
    [meta(image('bench-test.jpg', 'testing')), 'unfinished-only'],
    [meta(image('front-original.jpg', 'photos')), 'unfinished-only'],
    [meta(image('bench-test.jpg', 'testing'), image('front.jpg', 'photos')), 'publishable'],
    [meta(image('front-original.jpg', 'photos'), image('front-processed.jpg', 'photos')), 'publishable'],
  ];
  for (const [raw, bucket] of cases) assert.equal(classifyListingPhotos(raw).bucket, bucket, JSON.stringify(raw));
});

test('11759-style records (testing shots only) get a warning reason; finished photos do not', () => {
  const testingOnly = { 'Workflow Image Metadata JSON': meta(image('bench-1.jpg', 'testing'), image('bench-2.jpg', 'testing')) };
  assert.match(getUnfinishedListingPhotoReason(testingOnly) ?? '', /testing-stage shots or original photos/);
  assert.match(getUnfinishedListingPhotoReason({}) ?? '', /no photos/);
  assert.equal(getUnfinishedListingPhotoReason({ 'Workflow Image Metadata JSON': meta(image('front-processed.jpg', 'photos')) }), null);
  // Drafts can carry the metadata under its other stored names.
  assert.equal(getUnfinishedListingPhotoReason({ workflow_image_metadata_json: meta(image('front.jpg', 'photos')) }), null);
});

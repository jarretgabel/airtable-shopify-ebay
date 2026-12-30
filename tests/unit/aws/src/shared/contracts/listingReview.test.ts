import test from 'node:test';
import assert from 'node:assert/strict';
import { buildListingReviewMessage, getListingReviewIssues, hasReviewMarker, titleEndsWithRecordId } from '../../../../../../aws/src/shared/contracts/listingReview.js';
import { buildUsedGearItemTitle } from '../../../../../../aws/src/shared/contracts/usedGearItemTitle.js';

const recordId = 'recAbCdEfGh123456';
const clean = {
  'Item Title': 'MIT MI-330 Shotgun',
  Description: 'Interconnect cable. Check the photos.',
  'Key Features (Key, Value)': 'Connector Type,RCA\nCable Length,One meter',
};

for (const target of ['shopify', 'ebay'] as const) {
  test(`${target}: a reviewed listing has no issues`, () => {
    assert.deepEqual(getListingReviewIssues({ target, fields: clean, recordId, bodyHtml: '<p>Check it out</p>' }), []);
  });

  test(`${target}: names every field left to review`, () => {
    const fields = {
      'Item Title': `MIT MI-330 [CHECK] - ${recordId.slice(3)}`,
      Description: 'Rated for 47k ohms [check]',
      'Key Features (Key, Value)': 'Connector Type,RCA\nImpedance Rating,Medium (47k-100k ohms) [CHECK]\nShotgun Design,Dual conductors [CHECK]',
    };
    assert.deepEqual(getListingReviewIssues({ target, fields, recordId, bodyHtml: '<li>[CHECK]</li>' }), [
      'Title contains [CHECK]',
      'Title ends in the internal record ID',
      'Description contains [CHECK]',
      'Key Features contain [CHECK] (Impedance Rating, Shotgun Design)',
    ]);
  });

  test(`${target}: reads key features saved as JSON text or as a list`, () => {
    const features = [{ feature: 'Design', value: 'Dual [CHECK]' }, { feature: 'Length', value: '1 m' }];
    for (const value of [features, JSON.stringify(features)]) {
      assert.deepEqual(getListingReviewIssues({ target, fields: { ...clean, 'Key Features': value, 'Key Features (Key, Value)': '' }, recordId }), [
        'Key Features contain [CHECK] (Design)',
      ]);
    }
  });

  test(`${target}: catches a marker that reaches the page from another field`, () => {
    assert.deepEqual(getListingReviewIssues({ target, fields: clean, recordId, bodyHtml: '<p>Recapped [CHECK]</p>' }), [
      'Listing page contains [CHECK] (look in the testing and cosmetic notes)',
    ]);
  });
}

test('only the title a channel uses is checked', () => {
  const fields = { ...clean, 'Item Title': `MIT MI-330 - ${recordId.slice(3)}`, 'Shopify Title': 'MIT MI-330' };
  assert.deepEqual(getListingReviewIssues({ target: 'shopify', fields, recordId }), []);
  assert.deepEqual(getListingReviewIssues({ target: 'ebay', fields, recordId }), ['Title ends in the internal record ID']);
});

test('recognizes the titles our own title builder makes, and no model numbers', () => {
  assert.equal(titleEndsWithRecordId(buildUsedGearItemTitle({ make: 'MIT', model: 'MI-330', recordId }), recordId), true);
  assert.equal(titleEndsWithRecordId('MIT MI-330', recordId), false);
  assert.equal(titleEndsWithRecordId('Quad 33 - 303', 'rec303'), false);
  assert.equal(titleEndsWithRecordId('MIT MI-330 - ZyXwVuTs654321', recordId), false);
  assert.equal(titleEndsWithRecordId('MIT MI-330', undefined), false);
});

test('matches marker variants but not ordinary words', () => {
  assert.equal(hasReviewMarker('RCA [CHECK: photo 3]'), true);
  assert.equal(hasReviewMarker('Checked and tested [Checked]'), false);
});

test('explains the marker only when there is one', () => {
  assert.equal(buildListingReviewMessage('eBay', ['Title ends in the internal record ID']), 'Fix before publishing to eBay: Title ends in the internal record ID.');
  assert.match(buildListingReviewMessage('Shopify', ['Title contains [CHECK]']), /remove \[CHECK\], or delete the fact\.$/);
});

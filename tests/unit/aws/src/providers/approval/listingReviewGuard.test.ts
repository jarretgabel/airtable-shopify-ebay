import test from 'node:test';
import assert from 'node:assert/strict';
import { executeApprovalPublish } from '../../../../../../aws/src/providers/approval/publish.js';
import { publishApprovalListingToShopify } from '../../../../../../aws/src/providers/shopify/approvalPublish.js';
import { buildEbayDraftPayloadBundleFromApprovalFields } from '../../../../../../aws/src/providers/ebay/approvalDraft.js';

const recordId = 'recAbCdEfGh123456';
const unreviewed = { SKU: '1', 'Item Title': 'MIT MI-330', 'Key Features (Key, Value)': 'Shotgun Design,Dual conductors [CHECK]' };

async function publish(fields: Record<string, unknown>) {
  let ebayPushes = 0;
  const result = await executeApprovalPublish({ target: 'both', source: 'approval-combined', recordId, fields }, {
    // The real Shopify publish: the guard must stop it before any network or database call.
    publishApprovalListingToShopify: (params) => publishApprovalListingToShopify({ ...params, preview: { effectiveProduct: { title: 'MIT MI-330' } } as never }),
    getConfiguredRecord: async () => ({ id: recordId, createdTime: 'now', fields: {} }),
    normalizeApprovalFields: async () => { throw new Error('no preview'); },
    buildEbayDraftPayloadBundleFromApprovalFields,
    pushApprovalBundleToEbay: async () => {
      ebayPushes += 1;
      return { sku: '1', offerId: 'o', listingId: 'l', wasExistingOffer: false };
    },
  });
  return { result, ebayPushes };
}

test('refuses unreviewed facts on both channels', async () => {
  const { result, ebayPushes } = await publish(unreviewed);
  assert.equal(ebayPushes, 0);
  assert.equal(result.shopify, undefined);
  assert.equal(result.ebay, undefined);
  assert.deepEqual(result.failures.map((failure) => failure.target), ['shopify', 'ebay']);
  result.failures.forEach((failure) => assert.match(failure.message, /Key Features contain \[CHECK\] \(Shotgun Design\)/));
});

test('refuses a title that ends in the record ID on both channels', async () => {
  const { result, ebayPushes } = await publish({ SKU: '1', 'Item Title': `MIT MI-330 - ${recordId.slice(3)}` });
  assert.equal(ebayPushes, 0);
  assert.equal(result.failures.length, 2);
  result.failures.forEach((failure) => assert.match(failure.message, /Title ends in the internal record ID/));
});

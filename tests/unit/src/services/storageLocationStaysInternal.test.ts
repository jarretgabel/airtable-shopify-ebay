import { buildEbayDraftPayloadBundleFromApprovalFields } from '@/services/ebayDraftFromAirtable';
import { buildShopifyDraftProductFromApprovalFields } from '@/services/shopifyDraftFromAirtable';

// Storage Location (#34) is internal: where an item sits in the office. It must never reach a marketplace.
const LOCATION = 'Palette 3 ZZ-STORAGE-MARKER';
const fields = {
  SKU: 'SKU-STORAGE-1',
  Make: 'McIntosh',
  Model: 'MC275',
  'Item Title': 'McIntosh MC275 Tube Amplifier',
  'Shopify Title': 'McIntosh MC275 Tube Amplifier',
  'eBay Title': 'McIntosh MC275 Tube Amplifier',
  Description: 'Tested and working.',
  Price: 4500,
  Condition: 'Used',
  'Storage Location': LOCATION,
};

describe('Storage Location stays internal', () => {
  it('is not in the Shopify draft product', () => {
    expect(JSON.stringify(buildShopifyDraftProductFromApprovalFields(fields))).not.toContain('ZZ-STORAGE-MARKER');
  });

  it('is not in the eBay inventory item or offer', () => {
    expect(JSON.stringify(buildEbayDraftPayloadBundleFromApprovalFields(fields))).not.toContain('ZZ-STORAGE-MARKER');
  });
});

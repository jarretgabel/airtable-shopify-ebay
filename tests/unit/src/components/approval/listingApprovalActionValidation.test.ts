import { describe, expect, it } from 'vitest';
import { getChangedWeightValidationError, getListingReviewValidationNotice } from '@/components/approval/listingApprovalActionValidation';

describe('getChangedWeightValidationError', () => {
  it.each([
    'Weight',
    'Shipping Weight',
    'Shopify REST Variant 1 Weight',
    'shopify_rest_variant_1_weight',
    'eBay Inventory Package Weight Value',
  ])('rejects free text in %s', (fieldName) => {
    expect(getChangedWeightValidationError([fieldName], { [fieldName]: '45 lbs each' })).toContain('"45 lbs each"');
  });

  it('allows blank and plain weights', () => {
    expect(getChangedWeightValidationError(['Weight', 'Shipping Weight'], { Weight: '', 'Shipping Weight': '90 lbs' })).toBeNull();
  });

  it('ignores weight units and weights that were not changed', () => {
    expect(getChangedWeightValidationError(
      ['Price', 'eBay Inventory Package Weight Unit'],
      { Price: '100', 'eBay Inventory Package Weight Unit': 'POUND', Weight: '45 lbs each' },
    )).toBeNull();
  });
});

describe('getListingReviewValidationNotice', () => {
  const fields = { 'Item Title': 'MIT MI-330', Description: 'Cable [CHECK]' };

  it.each([['shopify', 'Shopify'], ['ebay', 'eBay'], ['both', 'Shopify and eBay']] as const)('blocks %s and names the field once', (target, label) => {
    expect(getListingReviewValidationNotice(target, 'recAbCdEfGh123456', fields)).toEqual({
      title: 'Listing needs review',
      message: `Fix before publishing to ${label}: Description contains [CHECK]. Confirm each marked fact and remove [CHECK], or delete the fact.`,
    });
  });

  it('lets a reviewed listing through', () => {
    expect(getListingReviewValidationNotice('both', 'recAbCdEfGh123456', { ...fields, Description: 'Cable' })).toBeNull();
  });

  it('names only the channel with a problem', () => {
    const notice = getListingReviewValidationNotice('both', 'rec1', { 'Item Title': 'MIT' }, { ebay: '<p>[CHECK]</p>' });
    expect(notice?.message).toMatch(/^Fix before publishing to eBay: Listing page contains/);
  });
});

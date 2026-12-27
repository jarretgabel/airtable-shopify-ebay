import { describe, expect, it } from 'vitest';
import { getChangedWeightValidationError } from '@/components/approval/listingApprovalActionValidation';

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

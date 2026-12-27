import { describe, expect, it } from 'vitest';
import { buildShopifyPreviewProduct } from '@/services/shopifyPreviewProduct';

describe('buildShopifyPreviewProduct', () => {
  it('returns the product when the values are valid', () => {
    const { product, error } = buildShopifyPreviewProduct({ Title: 'Amp', 'Shipping Weight': '90 lbs' });
    expect(error).toBeNull();
    expect(product?.variants?.[0]).toMatchObject({ weight: 90, weight_unit: 'lb' });
  });

  it.each(['Shipping Weight', 'Weight'])('returns the weight rule message for free text in %s', (fieldName) => {
    const { product, error } = buildShopifyPreviewProduct({ Title: 'Amp', [fieldName]: '45 lbs each' });
    expect(product).toBeNull();
    expect(error).toContain('You entered "45 lbs each"');
  });

  it('passes on other errors, such as an unsupported unit', () => {
    expect(buildShopifyPreviewProduct({ Title: 'Amp', 'Shipping Weight': '2', 'Weight Unit': 'stones' }).error).toBe('Unsupported Shopify weight unit: stones');
  });
});

import { getShippingWeightInputError } from '@contracts/shippingWeightInput';
import { buildShopifyDraftProductFromApprovalFields, SHOPIFY_WEIGHT_FIELD_CANDIDATES } from '@/services/shopifyDraftFromRecordsProduct';
import { getField, type ApprovalFieldMap } from '@/services/shopifyDraftFromRecords/shared';
import type { ShopifyProduct } from '@/types/shopify';

export interface ShopifyPreviewProduct {
  product: ShopifyProduct | null;
  error: string | null;
}

/** Builds the product for on-screen previews. The strict builder throws on values Shopify rejects; a page must show that, not crash. */
export function buildShopifyPreviewProduct(fields: ApprovalFieldMap): ShopifyPreviewProduct {
  try {
    return { product: buildShopifyDraftProductFromApprovalFields(fields), error: null };
  } catch (error) {
    const weightError = getShippingWeightInputError(getField(fields, [...SHOPIFY_WEIGHT_FIELD_CANDIDATES]));
    return { product: null, error: weightError ?? (error instanceof Error ? error.message : 'The Shopify preview could not be built.') };
  }
}

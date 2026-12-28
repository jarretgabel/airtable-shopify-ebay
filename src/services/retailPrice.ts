import { parsePickupSetAmount } from '@/services/usedGearPickupSetPricing';

// What the item sells for new. Internal only; never sent to Shopify or eBay.
export const RETAIL_PRICE_FIELD_NAME = 'Retail Price';
export const RETAIL_PRICE_LABEL = 'Retail Price';
export const RETAIL_PRICE_HELP = 'What the item sells for new, in dollars. Internal only: never sent to Shopify or eBay.';

/** The record update for a Retail Price input; an empty input clears the stored value. */
export function buildRetailPriceUpdate(value: string): Record<string, number | null> {
  const text = value.trim();
  if (!text) return { [RETAIL_PRICE_FIELD_NAME]: null };
  if (!/^\$?\s*[\d,]+(\.\d+)?$/.test(text)) throw new Error('Retail Price must be a dollar amount, like 2500.');
  return { [RETAIL_PRICE_FIELD_NAME]: parsePickupSetAmount(text) };
}

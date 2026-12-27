const PLAIN_POUNDS = /^\d+(?:\.\d+)?\s*(?:lbs?|pounds?)?$/i;

/** The forms take one total weight in pounds; Shopify rejects text such as "45 lbs each". Blank is allowed. */
export function getShippingWeightInputError(value: string | null | undefined): string | null {
  const weight = value?.trim();
  if (!weight || PLAIN_POUNDS.test(weight)) return null;
  return `Weight must be one total number in pounds, such as 90 or 90 lbs. For a pair or several boxes, add the weights together. You entered "${weight}".`;
}

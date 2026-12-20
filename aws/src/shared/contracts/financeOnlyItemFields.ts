/**
 * Item fields only finance roles see: what we paid and who we bought it from (#33, tracker #49).
 * The browser hides them on screen; the API strips them for every other role.
 */
export const FINANCE_ONLY_ITEM_FIELDS: readonly string[] = [
  'Cost',
  'Purchase Price',
  'Acquired From',
  'Original Owner',
  'Seller Email',
  'Seller Phone',
  'Seller Zip Code',
  'Seller Location',
];

const FINANCE_ONLY_ITEM_FIELD_SET = new Set(FINANCE_ONLY_ITEM_FIELDS);

/** Admin, owner and developer; matches the full-access roles. */
export function canViewFinanceOnlyItemFields(role: string): boolean {
  return role === 'admin' || role === 'owner' || role === 'developer';
}

export function isFinanceOnlyItemField(fieldName: string): boolean {
  return FINANCE_ONLY_ITEM_FIELD_SET.has(fieldName);
}

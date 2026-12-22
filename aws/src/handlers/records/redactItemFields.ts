import { HttpError } from '../../shared/errors.js';
import { canViewFinanceOnlyItemFields, isFinanceOnlyItemField } from '../../shared/contracts/financeOnlyItemFields.js';

interface FieldRecord {
  fields: Record<string, unknown>;
}

// Sources that read the item table (used-gear workflow / combined listings).
const ITEM_SOURCES = new Set([
  'used-gear-workflow',
  'inventory-directory',
  'approval-combined',
  'approval-ebay',
  'approval-shopify',
]);

export function isItemSource(source: string): boolean {
  return ITEM_SOURCES.has(source);
}

function mustRedact(role: string, source: string): boolean {
  return isItemSource(source) && !canViewFinanceOnlyItemFields(role);
}

function withoutFinanceOnlyFields(fields: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(fields).filter(([name]) => !isFinanceOnlyItemField(name)));
}

/** Cost and seller contact leave the server only for finance roles. */
export function redactItemRecord<T extends FieldRecord>(role: string, source: string, record: T): T {
  return mustRedact(role, source) ? { ...record, fields: withoutFinanceOnlyFields(record.fields) } : record;
}

export function redactItemRecords<T extends FieldRecord>(role: string, source: string, records: T[]): T[] {
  return mustRedact(role, source) ? records.map((record) => redactItemRecord(role, source, record)) : records;
}

/** Saves from other roles never touch Cost or seller contact, so a form that sends them blank cannot wipe them. */
export function dropFinanceOnlyWriteFields(role: string, source: string, fields: Record<string, unknown>): Record<string, unknown> {
  return mustRedact(role, source) ? withoutFinanceOnlyFields(fields) : fields;
}

/** Sorting, filtering or searching on a hidden field would reveal its values, so other roles may not. */
export function assertReadOptionsAllowed(
  role: string,
  source: string,
  options: { sort?: { field: string }; filters?: Record<string, unknown>; searchFields?: string[] },
): void {
  if (!mustRedact(role, source)) return;
  const named = [
    ...(options.sort ? [options.sort.field] : []),
    ...Object.keys(options.filters ?? {}),
    ...(options.searchFields ?? []),
  ];
  const hidden = named.filter(isFinanceOnlyItemField);
  if (hidden.length > 0) {
    throw new HttpError(403, `Your role cannot sort, filter or search by ${[...new Set(hidden)].join(', ')}.`, {
      service: 'auth',
      code: 'AUTH_FIELD_FORBIDDEN',
      retryable: false,
    });
  }
}

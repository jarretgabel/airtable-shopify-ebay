import { updateConfiguredRecord } from '@/services/app-api/airtable';
import { getUsedGearRecordItemTitle } from '@/services/usedGearItemTitle';
import {
  distributeUsedGearPendingReviewTotal,
  loadUsedGearOperationalRecordContext,
  normalizeAllocationText,
  normalizeNullableCurrency,
  type UsedGearPendingReviewAllocationMode,
} from '@/services/usedGearQueue';
import type { AirtableRecord } from '@/types/airtable';

/** One item's prices inside its pickup set, as the intake form shows them (#30). */
export interface PickupSetPricingItem {
  recordId: string;
  title: string;
  sku: string;
  offerAmount: string;
  paidAmount: string;
}

export interface PickupSetPricing {
  /** The Pick Up ID when the item shares it with other items; null for an item on its own. */
  pickUpId: string | null;
  confirmedGrandTotal: string;
  allocationMode: UsedGearPendingReviewAllocationMode;
  allocationNotes: string;
  items: PickupSetPricingItem[];
}

export interface PickupSetPricingSaveInput {
  confirmedGrandTotal: string;
  allocationMode: UsedGearPendingReviewAllocationMode;
  allocationNotes: string;
  items: Array<Pick<PickupSetPricingItem, 'recordId' | 'offerAmount' | 'paidAmount'>>;
}

function text(fields: Record<string, unknown>, name: string): string {
  const value = fields[name];
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return typeof value === 'string' ? value : '';
}

/** Parses a typed amount; blank or not a number is null. */
export function parsePickupSetAmount(value: string): number | null {
  const parsed = Number.parseFloat(value.replace(/[$,\s]/g, ''));
  return value.trim() && Number.isFinite(parsed) ? normalizeNullableCurrency(parsed) : null;
}

function toItem(record: AirtableRecord): PickupSetPricingItem {
  return {
    recordId: record.id,
    title: getUsedGearRecordItemTitle(record.fields, record.id),
    sku: text(record.fields, 'SKU'),
    offerAmount: text(record.fields, 'Offer Amount'),
    paidAmount: text(record.fields, 'Paid Amount'),
  };
}

/** Loads the prices for an item and, when it shares a Pick Up ID, every other item in that set. */
export async function loadPickupSetPricing(recordId: string): Promise<PickupSetPricing> {
  const { record, group } = await loadUsedGearOperationalRecordContext(recordId);
  const records = group ? [record, ...group.records.filter((candidate) => candidate.id !== record.id)] : [record];
  return {
    pickUpId: group ? group.label : null,
    confirmedGrandTotal: text(record.fields, 'Confirmed Grand Total'),
    allocationMode: text(record.fields, 'Allocation Mode') === 'Manual Override' ? 'Manual Override' : 'Equal Split',
    allocationNotes: text(record.fields, 'Allocation Notes'),
    items: records.map(toItem),
  };
}

/**
 * Saves offer, paid, grand total and allocation for every item in the set, one record at a time. With Equal Split and a
 * grand total, the total is divided across the items as their offers; otherwise each item keeps the offer typed for it.
 * It never changes a Workflow Status or Pick Up ID.
 */
export async function savePickupSetPricing(input: PickupSetPricingSaveInput): Promise<void> {
  if (input.items.length === 0) throw new Error('A pickup set needs at least one item.');
  const grandTotal = parsePickupSetAmount(input.confirmedGrandTotal);
  const splitOffers = input.allocationMode === 'Equal Split' && grandTotal !== null
    ? distributeUsedGearPendingReviewTotal(grandTotal, input.items.length)
    : null;

  for (const [index, item] of input.items.entries()) {
    await updateConfiguredRecord('used-gear-workflow', item.recordId, {
      'Offer Amount': splitOffers ? splitOffers[index] : parsePickupSetAmount(item.offerAmount),
      'Paid Amount': parsePickupSetAmount(item.paidAmount),
      'Confirmed Grand Total': grandTotal,
      'Allocation Mode': grandTotal !== null ? input.allocationMode : null,
      'Allocation Notes': grandTotal !== null ? normalizeAllocationText(input.allocationNotes) : null,
    }, { typecast: true });
  }
}

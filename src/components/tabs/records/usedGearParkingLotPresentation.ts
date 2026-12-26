import { displayInventoryValue, extractInventoryScalarValue } from '@/services/inventoryDirectory';
import type { ListingRecord } from '@/types/records';

const PENDING_REVIEW_STATUS = 'Pending Review';
const ACCEPTED_AWAITING_ARRIVAL_STATUS = 'Accepted - Awaiting Arrival';
const ACCEPTED_ARRIVED_AWAITING_SKU_STATUS = 'Accepted - Arrived, Awaiting SKU';
const ACCEPTED_ARRIVED_AWAITING_MISSING_ITEM_STATUS = 'Accepted - Arrived, Awaiting Missing Item';

function hasAcceptedParkingLotMarkers(record: ListingRecord): boolean {
  const qualificationComplete = record.fields['Qualification Complete'];
  const acceptedAt = extractInventoryScalarValue(record.fields['Accepted At']);
  const acceptedBy = extractInventoryScalarValue(record.fields['Accepted By']);

  return qualificationComplete === true
    || qualificationComplete === 'true'
    || qualificationComplete === '1'
    || qualificationComplete === 1
    || acceptedAt.length > 0
    || acceptedBy.length > 0;
}

function stripParkingLotStatusSuffixes(value: string): string {
  return value
    .replace(/\s+(awaiting sku|awaiting arrival|awaiting missing item)$/i, '')
    .trim();
}

export function getParkingLotItemTitle(record: ListingRecord): string {
  const make = displayInventoryValue(record.fields.Make);
  const model = stripParkingLotStatusSuffixes(displayInventoryValue(record.fields.Model));

  return [make, model].filter(Boolean).join(' · ');
}

export function getParkingLotEffectiveStatus(record: ListingRecord): string {
  const workflowStatus = extractInventoryScalarValue(record.fields['Workflow Status']);

  if (workflowStatus && workflowStatus !== PENDING_REVIEW_STATUS) {
    return workflowStatus;
  }

  if (!hasAcceptedParkingLotMarkers(record)) {
    return workflowStatus || 'Unknown';
  }

  const arrivalDate = extractInventoryScalarValue(record.fields['Arrival Date']);
  const sku = extractInventoryScalarValue(record.fields.SKU);

  if (!arrivalDate) {
    return ACCEPTED_AWAITING_ARRIVAL_STATUS;
  }

  if (!sku) {
    return ACCEPTED_ARRIVED_AWAITING_SKU_STATUS;
  }

  return ACCEPTED_ARRIVED_AWAITING_MISSING_ITEM_STATUS;
}

/** The status as stored, e.g. "Accepted - Arrived, Awaiting SKU". */
export function getParkingLotStatusLabel(record: ListingRecord): string {
  return getParkingLotEffectiveStatus(record);
}
/** Who sent the item in: the seller name from the quote form or manual entry. */
export function getParkingLotSubmittedBy(record: ListingRecord): string {
  return extractInventoryScalarValue(record.fields['Acquired From']);
}

/** The first seller name in a batch, since one submission has one seller. */
export function getParkingLotGroupSubmittedBy(records: ListingRecord[]): string {
  return records.map(getParkingLotSubmittedBy).find(Boolean) ?? '';
}

/** Every SKU assigned in a batch so far; empty when none has one. */
export function getParkingLotGroupSkus(records: ListingRecord[]): string {
  return records.map((record) => extractInventoryScalarValue(record.fields.SKU)).filter(Boolean).join(', ');
}

/** The value a whole batch shares, or null when its items differ. */
export function getSharedGroupValue(records: ListingRecord[], getValue: (record: ListingRecord) => string): string | null {
  const values = new Set(records.map(getValue));
  return values.size === 1 ? [...values][0] : null;
}

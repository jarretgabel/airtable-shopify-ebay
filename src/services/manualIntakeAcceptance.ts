import { isParkingLotStatus } from '@/services/usedGearQueue';
import { getUsedGearWorkflowStatus } from '@/services/usedGearWorkflow';
import { buildWorkflowStatusMoveFields } from '@/services/usedGearWorkflowStatusMove';

export const MANUAL_INTAKE_ACCEPTED_STATUS = 'Testing In Progress';

interface ManualIntakeAcceptanceInput {
  sku: string;
  arrivalDate: string;
  /** Fields of the record being edited; empty for a new item. */
  currentFields: Record<string, unknown>;
  userName: string;
  nowIso: string;
}

const MISSING_ITEM_STATUS = 'Accepted - Arrived, Awaiting Missing Item';

/** True for a new item or one still in Parking Lot, so a SKU on the form accepts it. Items waiting on a missing piece stay put. */
export function canAcceptFromManualIntake(currentFields: Record<string, unknown>): boolean {
  const status = getUsedGearWorkflowStatus(currentFields);
  return !status || (isParkingLotStatus(status) && status !== MISSING_ITEM_STATUS);
}

/**
 * A SKU on a manual intake item means it is accepted and arrived: save the SKU and Arrival Date and move it to Testing.
 * Returns no fields when there is no SKU (the item stays in Parking Lot) or the item is already past Parking Lot.
 */
export function buildManualIntakeAcceptanceFields({ sku, arrivalDate, currentFields, userName, nowIso }: ManualIntakeAcceptanceInput): Record<string, unknown> {
  const normalizedSku = sku.trim();
  if (!normalizedSku || !canAcceptFromManualIntake(currentFields)) return {};

  const normalizedArrivalDate = arrivalDate.trim();
  if (!normalizedArrivalDate) throw new Error('Arrival Date is required when a SKU is entered.');

  const alreadyAccepted = typeof currentFields['Accepted At'] === 'string' && currentFields['Accepted At'].trim();
  return {
    SKU: normalizedSku,
    'Arrival Date': normalizedArrivalDate,
    'Qualification Complete': true,
    ...(alreadyAccepted ? {} : { 'Accepted By': userName.trim() || undefined, 'Accepted At': nowIso }),
    'Trash Status': null,
    'Unqualified Reason': null,
    ...buildWorkflowStatusMoveFields(currentFields, MANUAL_INTAKE_ACCEPTED_STATUS, nowIso),
  };
}

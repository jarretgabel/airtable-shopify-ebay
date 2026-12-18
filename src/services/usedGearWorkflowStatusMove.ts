import { hasFullAccessRole } from '@/auth/roleAccess';
import type { UserRole } from '@/stores/auth/authTypes';
import {
  USED_GEAR_WORKFLOW_STATUS_FIELD,
  USED_GEAR_WORKFLOW_STATUSES,
  type UsedGearWorkflowStatus,
} from '@/services/usedGearWorkflow';

/** Normally set by marketplace webhooks and sale/shipping actions; only full-access roles (admin, owner, developer) may pick them by hand. */
const RESTRICTED_STATUSES: ReadonlySet<string> = new Set<UsedGearWorkflowStatus>([
  'Listed, Shopify',
  'Listed, eBay',
  'Stale Listing, Shopify',
  'Stale Listing, eBay',
  'Sold - Ready to Ship',
  'Shipped',
]);

/** Timestamp set the first time an item enters a status; kept as-is on later visits. */
const ENTRY_TIMESTAMP_FIELDS: Partial<Record<UsedGearWorkflowStatus, string>> = {
  'Awaiting Pre-Listing Review': 'Awaiting Pre-Listing Review At',
  'Listed, Shopify': 'Listed At',
  'Listed, eBay': 'Listed At',
  'Stale Listing, Shopify': 'Stale Listing At',
  'Stale Listing, eBay': 'Stale Listing At',
  'Sold - Ready to Ship': 'Sold Ready To Ship At',
  Shipped: 'Shipped At',
};

export function isRestrictedWorkflowStatus(status: string): boolean {
  return RESTRICTED_STATUSES.has(status);
}

/** Statuses the user may pick; the current status is always listed so the control shows it. */
export function getSelectableWorkflowStatuses(role: UserRole | null, current: string | null): UsedGearWorkflowStatus[] {
  const fullAccess = role !== null && hasFullAccessRole(role);
  return USED_GEAR_WORKFLOW_STATUSES.filter((status) => fullAccess || !RESTRICTED_STATUSES.has(status) || status === current);
}

/** Forward along the workflow; Unqualified is off the path, so moves into or out of it are not forward. */
export function isForwardWorkflowMove(from: string | null, to: string): boolean {
  if (!from || from === 'Unqualified' || to === 'Unqualified') return false;
  const order = USED_GEAR_WORKFLOW_STATUSES as readonly string[];
  const fromIndex = order.indexOf(from);
  return fromIndex >= 0 && order.indexOf(to) > fromIndex;
}

/**
 * Fields for moving a record to `to`. The server stamps the stage being left (Signed At/By) and logs the move;
 * this adds the entry timestamp for statuses that have one, unless the record already has it.
 */
export function buildWorkflowStatusMoveFields(
  currentFields: Record<string, unknown>,
  to: UsedGearWorkflowStatus,
  nowIso: string,
): Record<string, unknown> {
  const fields: Record<string, unknown> = { [USED_GEAR_WORKFLOW_STATUS_FIELD]: to };
  const entryField = ENTRY_TIMESTAMP_FIELDS[to];
  const existing = entryField ? currentFields[entryField] : undefined;
  if (entryField && !(typeof existing === 'string' && existing.trim())) fields[entryField] = nowIso;
  return fields;
}

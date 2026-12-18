/** Every Workflow Status value, in workflow order. Shared by the app and the assistant. */
export const USED_GEAR_WORKFLOW_STATUSES = [
  'Pending Review',
  'Unqualified',
  'Accepted - Awaiting Arrival',
  'Accepted - Arrived, Awaiting SKU',
  'Accepted - Arrived, Awaiting Missing Item',
  'Testing In Progress',
  'Photography In Progress',
  'Awaiting Pre-Listing Review',
  'Approved for Publish',
  'Listed, Shopify',
  'Listed, eBay',
  'Stale Listing, Shopify',
  'Stale Listing, eBay',
  'Sold - Ready to Ship',
  'Shipped',
] as const;

export type UsedGearWorkflowStatusValue = (typeof USED_GEAR_WORKFLOW_STATUSES)[number];

/** Normally set by marketplace webhooks and sale/shipping actions; only full-access roles (admin, owner, developer) may pick them by hand. */
export const RESTRICTED_WORKFLOW_STATUSES: ReadonlySet<string> = new Set<UsedGearWorkflowStatusValue>([
  'Listed, Shopify',
  'Listed, eBay',
  'Stale Listing, Shopify',
  'Stale Listing, eBay',
  'Sold - Ready to Ship',
  'Shipped',
]);

export function isUsedGearWorkflowStatus(value: unknown): value is UsedGearWorkflowStatusValue {
  return typeof value === 'string' && (USED_GEAR_WORKFLOW_STATUSES as readonly string[]).includes(value);
}

/** A status change the assistant proposes; nothing moves until the user confirms it on the card. */
export interface AssistantStatusChange {
  recordId: string;
  itemTitle: string;
  sku?: string;
  from: UsedGearWorkflowStatusValue | null;
  to: UsedGearWorkflowStatusValue;
}

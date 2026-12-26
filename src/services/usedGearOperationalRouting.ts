import type { AppPage } from '@/auth/pages';
import { getUsedGearWorkflowStatus } from '@/services/usedGearWorkflow';

function encodeRecordId(recordId: string): string {
  return encodeURIComponent(recordId);
}

export function buildUsedGearManualIntakePath(recordId: string): string {
  return `/manual-intake/${encodeRecordId(recordId)}`;
}

/** Quote Requests opens items still under review, or in Trash, on the same intake form (#30). */
export function buildQuoteRequestPath(recordId: string): string {
  return `/quote-requests/${encodeRecordId(recordId)}`;
}

export function buildUsedGearTestingPath(recordId: string): string {
  return `/testing/${encodeRecordId(recordId)}`;
}

export function buildUsedGearPhotosPath(recordId: string): string {
  return `/photography/${encodeRecordId(recordId)}`;
}

export function shouldShowOperationalAction(
  recordId: string,
  fields: Record<string, unknown>,
  coveredPaths: string[],
): boolean {
  return !coveredPaths.includes(resolveUsedGearOperationalPath(recordId, fields));
}

export function resolveUsedGearOperationalPath(recordId: string, fields: Record<string, unknown>): string {
  const encodedRecordId = encodeRecordId(recordId);
  const status = getUsedGearWorkflowStatus(fields);
  const trashStatus = typeof fields['Trash Status'] === 'string' ? fields['Trash Status'].trim() : '';

  // Intake work for one item (review, trash, arrival, pricing) happens on the intake form (#30):
  // under Quote Requests while it is reviewed or in Trash, under Parking Lot once accepted.
  if (status === 'Unqualified' || status === 'Pending Review') {
    return buildQuoteRequestPath(recordId);
  }

  if (
    status === 'Accepted - Awaiting Arrival'
    || status === 'Accepted - Arrived, Awaiting SKU'
    || status === 'Accepted - Arrived, Awaiting Missing Item'
  ) {
    return buildUsedGearManualIntakePath(recordId);
  }

  if (trashStatus.length > 0) {
    return buildQuoteRequestPath(recordId);
  }

  if (status === 'Testing In Progress') {
    return `/testing/${encodedRecordId}`;
  }

  if (status === 'Photography In Progress') {
    return `/photography/${encodedRecordId}`;
  }

  if (
    status === 'Awaiting Pre-Listing Review'
    || status === 'Listed, Shopify'
    || status === 'Listed, eBay'
    || status === 'Stale Listing, Shopify'
    || status === 'Stale Listing, eBay'
  ) {
    return `/listings/${encodedRecordId}`;
  }

  if (status === 'Sold - Ready to Ship' || status === 'Shipped') {
    return `/sold-ready/${encodedRecordId}`;
  }

  return `/workflow-hub/${encodedRecordId}`;
}

const OPERATIONAL_PATH_PAGES: Array<[prefix: string, page: AppPage]> = [
  ['/manual-intake/', 'manual-intake'],
  ['/quote-requests/', 'jotform'],
  ['/testing/', 'testing'],
  ['/photography/', 'photos'],
  ['/listings/', 'listings'],
  ['/sold-ready/', 'post-publish'],
];

/** The page that owns an operational path, so callers can check access before linking to it. */
export function getUsedGearOperationalPage(path: string): AppPage {
  return OPERATIONAL_PATH_PAGES.find(([prefix]) => path.startsWith(prefix))?.[1] ?? 'inventory';
}

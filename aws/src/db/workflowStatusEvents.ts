import { AUDIOGON_RATING_REQUIRED_TO_FINISH_TESTING, hasAudiogonRatingValue } from '../shared/contracts/audiogonRating.js';
import type { Queryable } from './sellersSummary.js';

export const WORKFLOW_STATUS_FIELD = 'Workflow Status';

/** Who made a change; absent for webhooks and other system writes. */
export interface WorkflowStatusActor {
  name: string;
  email?: string;
}

/** Forward order of the used-gear workflow. Unqualified is off the path, so moves into or out of it are neither forward nor back. */
const FORWARD_ORDER: readonly string[] = [
  'Pending Review',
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
];

const PROCESSING = { signedAt: 'Processing Signed At', signedBy: 'Processing Signed By' } as const;

/** The stage-complete fields stamped when an item leaves the stage that owns a status. */
const STAGE_COMPLETE_FIELDS: Record<string, { signedAt: string; signedBy: string }> = {
  'Accepted - Awaiting Arrival': PROCESSING,
  'Accepted - Arrived, Awaiting SKU': PROCESSING,
  'Accepted - Arrived, Awaiting Missing Item': PROCESSING,
  'Testing In Progress': { signedAt: 'Testing Signed At', signedBy: 'Testing Signed By' },
  'Photography In Progress': { signedAt: 'Photography Signed At', signedBy: 'Photography Signed By' },
  'Awaiting Pre-Listing Review': { signedAt: 'Pre-Listing Reviewed At', signedBy: 'Pre-Listing Reviewed By' },
};

export function readWorkflowStatus(fields: Record<string, unknown>): string | null {
  const value = fields[WORKFLOW_STATUS_FIELD];
  const name = value && typeof value === 'object' ? (value as { name?: unknown }).name : value;
  return typeof name === 'string' && name.trim() ? name.trim() : null;
}

function rank(status: string | null): number {
  return status ? FORWARD_ORDER.indexOf(status) : -1;
}

/**
 * Stage-complete stamp for a forward move out of a stage: the latest time wins, so a stage that is
 * visited again is overwritten. Backward moves never clear it. Fields the caller already set are kept.
 */
export function buildStageCompletePatch(
  from: string | null,
  to: string | null,
  actor: WorkflowStatusActor | undefined,
  patch: Record<string, unknown>,
  at: string,
): Record<string, string> {
  const stage = from ? STAGE_COMPLETE_FIELDS[from] : undefined;
  const actorName = actor?.name.trim();
  if (!stage || !actorName || STAGE_COMPLETE_FIELDS[to ?? ''] === stage) return {};
  const fromRank = rank(from);
  const toRank = rank(to);
  if (fromRank < 0 || toRank <= fromRank) return {};
  const stamp: Record<string, string> = {};
  if (!(stage.signedAt in patch)) stamp[stage.signedAt] = at;
  if (!(stage.signedBy in patch)) stamp[stage.signedBy] = actorName;
  return stamp;
}

const TESTING_STATUS = 'Testing In Progress';
const AUDIOGON_RATING_FIELD = 'Audiogon Rating';

/**
 * Why a person may not move this item forward out of Testing, or null when they may: finishing Testing needs our
 * Audiogon Rating, either already saved or in the same write. System writes (no actor) are never blocked.
 */
export function findTestingCompleteBlocker(
  current: Record<string, unknown>,
  patch: Record<string, unknown>,
  actor: WorkflowStatusActor | undefined,
): string | null {
  if (!actor || !(WORKFLOW_STATUS_FIELD in patch)) return null;
  const from = readWorkflowStatus(current);
  const to = readWorkflowStatus(patch);
  if (from !== TESTING_STATUS || rank(to) <= rank(from)) return null;
  const rating = AUDIOGON_RATING_FIELD in patch ? patch[AUDIOGON_RATING_FIELD] : current[AUDIOGON_RATING_FIELD];
  return hasAudiogonRatingValue(rating) ? null : AUDIOGON_RATING_REQUIRED_TO_FINISH_TESTING;
}

/** Appends one event when the status changed; a no-op otherwise. Run inside the record's write transaction. */
export async function recordWorkflowStatusChange(
  db: Queryable,
  change: { baseId: string; tableId: string; recordId: string; from: string | null; to: string | null; actor?: WorkflowStatusActor; at: string },
): Promise<boolean> {
  if (change.from === change.to) return false;
  await db.query(
    `INSERT INTO workflow_status_events (base_id, table_id, record_id, from_status, to_status, changed_at, changed_by, changed_by_email)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      change.baseId, change.tableId, change.recordId, change.from, change.to, change.at,
      change.actor?.name.trim() || null, change.actor?.email?.trim() || null,
    ],
  );
  return true;
}

/**
 * Works out a write's status change: the stage-complete stamp to add (limited to fields the table has)
 * and the from/to pair to record once the row is saved.
 */
export function planWorkflowStatusChange(
  current: Record<string, unknown>,
  patch: Record<string, unknown>,
  knownFields: { has(name: string): boolean },
  actor: WorkflowStatusActor | undefined,
  at: string,
): { stamp: Record<string, string>; from: string | null; to: string | null } {
  const from = readWorkflowStatus(current);
  const to = WORKFLOW_STATUS_FIELD in patch ? readWorkflowStatus(patch) : from;
  const stamp = Object.fromEntries(
    Object.entries(buildStageCompletePatch(from, to, actor, patch, at)).filter(([name]) => knownFields.has(name)),
  );
  return { stamp, from, to };
}

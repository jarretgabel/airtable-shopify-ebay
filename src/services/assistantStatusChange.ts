import type { AssistantStatusChange } from '@contracts/usedGearWorkflowStatuses';
import { getConfiguredRecord } from '@/services/app-api/airtable';
import { moveUsedGearWorkflowRecord } from '@/services/usedGearQueue';
import { resolveUsedGearOperationalPath } from '@/services/usedGearOperationalRouting';
import { getUsedGearWorkflowStatus, USED_GEAR_WORKFLOW_STATUS_FIELD } from '@/services/usedGearWorkflow';
import { buildPendingReviewAcceptFields } from '@/services/usedGearWorkflowStatusMove';

/**
 * Applies a status change the user confirmed on the assistant's card, the same way the Workflow Status dropdown does.
 * Refuses if the item moved since the assistant looked, so a stale card never overwrites someone else's move.
 */
export async function applyAssistantStatusChange(change: AssistantStatusChange, userName: string): Promise<{ path: string }> {
  const record = await getConfiguredRecord('used-gear-workflow', change.recordId);
  const current = getUsedGearWorkflowStatus(record.fields);
  if ((current ?? null) !== change.from) {
    throw new Error(`This item is now in ${current ?? 'no status'}, not ${change.from ?? 'no status'}. Ask again to change it.`);
  }
  await moveUsedGearWorkflowRecord(
    change.recordId,
    record.fields,
    change.to,
    buildPendingReviewAcceptFields(record.fields, change.to, userName, new Date().toISOString()),
  );
  return { path: resolveUsedGearOperationalPath(change.recordId, { [USED_GEAR_WORKFLOW_STATUS_FIELD]: change.to }) };
}

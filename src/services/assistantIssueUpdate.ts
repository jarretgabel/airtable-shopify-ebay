import { ISSUE_DONE_STATUSES, ISSUE_STATUS_LABELS, type AssistantIssueUpdate } from '@contracts/issueUpdate';
import { issuesAppApi } from '@/services/app-api';

/**
 * Saves an issue change the user confirmed on the assistant's card through the same route as the Issues page,
 * so the signed-in user is recorded in the history. Refuses if the issue changed since the assistant looked.
 */
export async function applyAssistantIssueUpdate(update: AssistantIssueUpdate, resolutionNote: string): Promise<void> {
  const { issue } = await issuesAppApi.getIssue(update.issueId);
  if (update.status && issue.status !== update.status.from) {
    throw new Error(`Issue #${update.issueId} is now ${ISSUE_STATUS_LABELS[issue.status]}, not ${ISSUE_STATUS_LABELS[update.status.from]}. Ask again to change it.`);
  }
  if (update.priority && issue.priority !== update.priority.from) {
    throw new Error(`Issue #${update.issueId} now has ${issue.priority} priority, not ${update.priority.from}. Ask again to change it.`);
  }
  const takesNote = update.status !== undefined && ISSUE_DONE_STATUSES.includes(update.status.to);
  await issuesAppApi.updateIssue(update.issueId, {
    ...(update.status ? { status: update.status.to } : {}),
    ...(update.priority ? { priority: update.priority.to } : {}),
    ...(takesNote ? { resolutionNote: resolutionNote.trim() } : {}),
  });
}

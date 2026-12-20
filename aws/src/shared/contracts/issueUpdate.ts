/** Issue values the assistant can propose; kept equal to ISSUE_STATUSES and ISSUE_PRIORITIES in aws/src/db/issues.ts (checked there). */
export type AssistantIssueStatus = 'open' | 'in_progress' | 'blocked' | 'resolved' | 'closed' | 'wont_fix';
export type AssistantIssuePriority = 'low' | 'normal' | 'high' | 'urgent';

/** Moving an issue to one of these needs a resolution note saying what was done or why (tracker #53). */
export const ISSUE_STATUSES_NEEDING_NOTE: readonly AssistantIssueStatus[] = ['resolved', 'wont_fix'];
/** A resolution note can be set with any of these. */
export const ISSUE_DONE_STATUSES: readonly AssistantIssueStatus[] = ['resolved', 'closed', 'wont_fix'];
export const ISSUE_RESOLUTION_NOTE_MAX = 2000;

export function issueStatusNeedsNote(status: AssistantIssueStatus | undefined): boolean {
  return status !== undefined && ISSUE_STATUSES_NEEDING_NOTE.includes(status);
}

/**
 * A status and/or priority change the assistant prepared for one issue. Nothing saves until the user
 * presses Save on the card; the save goes through PATCH /api/issues/{id} as the signed-in user.
 */
export interface AssistantIssueUpdate {
  issueId: number;
  issueTitle: string;
  status?: { from: AssistantIssueStatus; to: AssistantIssueStatus };
  priority?: { from: AssistantIssuePriority; to: AssistantIssuePriority };
  /** Proposed resolution note; only with a done status. The user can edit it on the card. */
  resolutionNote?: string;
}

export const ISSUE_STATUS_LABELS: Record<AssistantIssueStatus, string> = {
  open: 'Open',
  in_progress: 'In progress',
  blocked: 'Blocked',
  resolved: 'Resolved',
  closed: 'Closed',
  wont_fix: "Won't fix",
};

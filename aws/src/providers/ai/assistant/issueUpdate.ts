import { ISSUE_PRIORITIES, ISSUE_STATUSES, getIssue } from '../../../db/issues.js';
import type { Queryable } from '../../../db/sellersSummary.js';
import {
  ISSUE_DONE_STATUSES,
  ISSUE_RESOLUTION_NOTE_MAX,
  ISSUE_STATUS_LABELS,
  issueStatusNeedsNote,
  type AssistantIssuePriority,
  type AssistantIssueStatus,
  type AssistantIssueUpdate,
} from '../../../shared/contracts/issueUpdate.js';

export const ISSUE_UPDATE_TOOL = {
  name: 'propose_issue_update',
  description: 'Prepare (not apply) a status and/or priority change for one issue in the Issues tracker, with a resolution note when resolving. The user must press Save on the card that appears; nothing changes until then. Cannot change assignees or add comments.',
  input_schema: {
    type: 'object',
    properties: {
      issue_id: { type: 'integer', description: 'Issue number' },
      status: { type: 'string', enum: [...ISSUE_STATUSES], description: 'New status, if it should change' },
      priority: { type: 'string', enum: [...ISSUE_PRIORITIES], description: 'New priority, if it should change' },
      resolution_note: { type: 'string', description: 'What was done or why. Required for resolved and wont_fix; allowed for closed. Use the user\'s words.' },
    },
    required: ['issue_id'],
  },
} as const;

const label = (status: AssistantIssueStatus) => ISSUE_STATUS_LABELS[status];

/** Checks the proposal against the issue as it is now. Access is checked by the caller (anyone with the Issues page, as on the page). */
export async function proposeIssueUpdate(db: Queryable, input: Record<string, unknown>): Promise<{ error: string } | AssistantIssueUpdate> {
  const id = Number(input.issue_id);
  if (!Number.isInteger(id) || id < 1) return { error: 'Invalid issue id.' };
  const status = input.status === undefined ? undefined : ISSUE_STATUSES.find((value) => value === input.status);
  if (input.status !== undefined && !status) return { error: `Unknown status. Use one of: ${ISSUE_STATUSES.join(', ')}.` };
  const priority = input.priority === undefined ? undefined : ISSUE_PRIORITIES.find((value) => value === input.priority);
  if (input.priority !== undefined && !priority) return { error: `Unknown priority. Use one of: ${ISSUE_PRIORITIES.join(', ')}.` };
  if (!status && !priority) return { error: 'Say which status or priority to change to.' };
  const note = typeof input.resolution_note === 'string' ? input.resolution_note.trim() : '';
  if (note.length > ISSUE_RESOLUTION_NOTE_MAX) return { error: `The resolution note is too long (${ISSUE_RESOLUTION_NOTE_MAX} characters at most).` };

  const issue = await getIssue(db, id);
  if (!issue) return { error: 'Issue not found.' };
  // Typed with the contract's values, so this stops compiling if the database's values drift from it.
  const from: AssistantIssueStatus = issue.status;
  const fromPriority: AssistantIssuePriority = issue.priority;
  const statusChanges = status !== undefined && status !== issue.status;
  const priorityChanges = priority !== undefined && priority !== issue.priority;
  if (!statusChanges && !priorityChanges) {
    return { error: `Issue #${id} is already ${label(from)} with ${issue.priority} priority; nothing to change.` };
  }
  const to = statusChanges ? status : undefined;
  if (note && !(to && ISSUE_DONE_STATUSES.includes(to))) {
    return { error: 'A resolution note only goes with a change to resolved, closed or wont_fix. Change the note on the Issues page instead.' };
  }
  const resolutionNote = note || (to && ISSUE_DONE_STATUSES.includes(to) ? issue.resolutionNote ?? '' : '');
  if (to && issueStatusNeedsNote(to) && !resolutionNote) {
    return { error: `Moving an issue to ${label(to)} needs a resolution note. Ask the user what was done or why, then call this again with resolution_note.` };
  }

  return {
    issueId: id,
    issueTitle: issue.title,
    ...(to ? { status: { from, to } } : {}),
    ...(priorityChanges && priority ? { priority: { from: fromPriority, to: priority } } : {}),
    ...(resolutionNote ? { resolutionNote } : {}),
  };
}

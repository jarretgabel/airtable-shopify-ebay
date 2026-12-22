import type { Issue, IssueStatus } from '@/services/app-api/issues';

export const BOARD_COLUMNS = ['open', 'in_progress', 'blocked', 'done'] as const;
export type BoardColumn = (typeof BOARD_COLUMNS)[number];

export const BOARD_COLUMN_LABELS: Record<BoardColumn, string> = {
  open: 'Open', in_progress: 'In progress', blocked: 'Blocked', done: 'Done',
};

const DONE_STATUSES: IssueStatus[] = ['resolved', 'closed', 'wont_fix'];
export const DONE_WINDOW_DAYS = 14;

function columnFor(issue: Issue, cutoff: number): BoardColumn | null {
  if (issue.status === 'open') return 'open';
  if (issue.status === 'in_progress') return 'in_progress';
  if (issue.status === 'blocked') return 'blocked';
  if (DONE_STATUSES.includes(issue.status)) {
    const when = new Date(issue.resolvedAt ?? issue.updatedAt).getTime();
    return when >= cutoff ? 'done' : null;
  }
  return null;
}

/** Buckets filtered issues into board columns; Done keeps only the last DONE_WINDOW_DAYS. */
export function boardColumns(rows: Issue[], now = new Date()): Record<BoardColumn, Issue[]> {
  const cutoff = now.getTime() - DONE_WINDOW_DAYS * 24 * 60 * 60 * 1000;
  const result: Record<BoardColumn, Issue[]> = { open: [], in_progress: [], blocked: [], done: [] };
  for (const issue of rows) {
    const column = columnFor(issue, cutoff);
    if (column) result[column].push(issue);
  }
  return result;
}

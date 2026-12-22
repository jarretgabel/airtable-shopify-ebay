import { useState } from 'react';
import { BOARD_COLUMNS, BOARD_COLUMN_LABELS, DONE_WINDOW_DAYS, boardColumns } from '@/components/issues/issueBoardColumns';
import { IssueBoardCard } from '@/components/issues/IssueBoardCard';
import { issuesAppApi } from '@/services/app-api';
import type { Issue, IssueStatus } from '@/services/app-api/issues';

export function IssueBoardView({ rows, openId, onToggle, onChanged }: {
  rows: Issue[];
  openId: number | null;
  onToggle: (id: number | null) => void;
  onChanged: () => void;
}) {
  const [busyId, setBusyId] = useState<number | null>(null);
  const [cardError, setCardError] = useState<{ id: number; message: string } | null>(null);
  const columns = boardColumns(rows);

  const changeStatus = async (issue: Issue, status: IssueStatus) => {
    setBusyId(issue.id);
    setCardError(null);
    try {
      await issuesAppApi.updateIssue(issue.id, { status });
      onChanged();
    } catch (reason) {
      setCardError({ id: issue.id, message: reason instanceof Error ? reason.message : 'Could not change status.' });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {BOARD_COLUMNS.map((column) => (
        <div key={column} className="grid content-start gap-2 rounded-xl border border-[var(--line)] bg-[var(--bg)] p-3">
          <h4 className="m-0 flex items-center justify-between text-[0.72rem] font-bold uppercase tracking-[0.1em] text-[var(--muted)]">
            {BOARD_COLUMN_LABELS[column]}
            <span className="rounded-full bg-[var(--panel-soft)] px-2 py-0.5 text-[0.7rem] font-semibold text-[var(--ink)]">{columns[column].length}</span>
          </h4>
          {column === 'done' ? <p className="m-0 text-[0.7rem] text-[var(--muted)]">Last {DONE_WINDOW_DAYS} days</p> : null}
          {columns[column].length === 0 ? <p className="m-0 text-sm text-[var(--muted)]">No issues.</p> : null}
          {columns[column].map((issue) => (
            <IssueBoardCard
              key={issue.id}
              issue={issue}
              open={openId === issue.id}
              busy={busyId === issue.id}
              error={cardError?.id === issue.id ? cardError.message : null}
              onOpen={() => onToggle(openId === issue.id ? null : issue.id)}
              onStatusChange={(status) => { void changeStatus(issue, status); }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

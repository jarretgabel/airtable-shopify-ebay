import { cap, KIND_LABELS, PRIORITY_TONE, SITE_LABELS, STATUS_LABELS } from '@/components/issues/issueLabels';
import { ISSUE_STATUSES, type Issue, type IssueStatus } from '@/services/app-api/issues';

export function IssueBoardCard({ issue, open, busy, error, onOpen, onStatusChange }: {
  issue: Issue;
  open: boolean;
  busy: boolean;
  error: string | null;
  onOpen: () => void;
  onStatusChange: (status: IssueStatus) => void;
}) {
  return (
    <div className={`grid gap-1.5 rounded-lg border p-2.5 text-sm transition-colors ${open ? 'border-[var(--accent)] bg-[var(--panel-soft)]' : 'border-[var(--line)] bg-[var(--panel)] hover:bg-[var(--panel-soft)]'}`}>
      <button type="button" className="text-left font-semibold text-[var(--ink)] underline-offset-2 hover:underline" aria-expanded={open} onClick={onOpen}>
        #{issue.id} {issue.title}
      </button>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.72rem] text-[var(--muted)]">
        <span className="uppercase">{KIND_LABELS[issue.kind]}</span>
        <span className={PRIORITY_TONE[issue.priority]}>{cap(issue.priority)}</span>
        <span>{SITE_LABELS[issue.site] ?? issue.site}</span>
        <span>{issue.assignedTo?.name ?? 'Unassigned'}</span>
        {issue.imageCount > 0 ? <span title="Screenshots attached">📎 {issue.imageCount}</span> : null}
      </div>
      <label className="grid gap-1 text-[0.72rem] text-[var(--muted)]">
        Status
        <select
          className="rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2 py-1 text-[0.8rem] text-[var(--ink)]"
          aria-label={`Change status for ${issue.title}`}
          value={issue.status}
          disabled={busy}
          onChange={(event) => onStatusChange(event.target.value as IssueStatus)}
        >
          {ISSUE_STATUSES.map((value) => <option key={value} value={value}>{STATUS_LABELS[value]}</option>)}
        </select>
      </label>
      {error ? <p role="alert" className="m-0 text-[0.72rem] text-[var(--chip-danger-ink)]">{error}</p> : null}
    </div>
  );
}

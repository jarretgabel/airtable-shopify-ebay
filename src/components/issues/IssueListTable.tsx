import { cap, dateTime, KIND_LABELS, PRIORITY_TONE, SITE_LABELS, STATUS_LABELS, STATUS_TONE } from '@/components/issues/issueLabels';
import type { Issue } from '@/services/app-api/issues';

export function IssueListTable({ rows, openId, onToggle }: {
  rows: Issue[];
  openId: number | null;
  onToggle: (id: number | null) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-[0.82rem]">
        <thead>
          <tr className="text-[0.68rem] uppercase tracking-[0.08em] text-[var(--muted)]">
            <th className="py-1 pr-3">#</th><th className="py-1 pr-3">Title</th><th className="py-1 pr-3">Site</th><th className="py-1 pr-3">Status</th><th className="py-1 pr-3">Priority</th>
            <th className="py-1 pr-3">Submitted by</th><th className="py-1 pr-3">Assigned to</th><th className="py-1 pr-3">Resolved by</th><th className="py-1 pr-3">Updated</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((issue) => (
            <tr key={issue.id} className={`cursor-pointer border-t border-[var(--line)] transition-colors hover:bg-[var(--panel-soft)] ${openId === issue.id ? 'bg-[var(--panel-soft)]' : ''}`} onClick={() => onToggle(openId === issue.id ? null : issue.id)}>
              <td className="py-1.5 pr-3">{issue.id}</td>
              <td className="py-1.5 pr-3">
                <button type="button" className="text-left underline-offset-2 hover:underline" aria-expanded={openId === issue.id} onClick={(event) => { event.stopPropagation(); onToggle(openId === issue.id ? null : issue.id); }}>{issue.title}</button>{issue.imageCount > 0 ? <span className="ml-2 text-[0.72rem] text-[var(--muted)]" title="Screenshots attached">📎 {issue.imageCount}</span> : null}
                <span className="ml-2 text-[0.7rem] uppercase text-[var(--muted)]">{KIND_LABELS[issue.kind]}</span>
              </td>
              <td className="py-1.5 pr-3 whitespace-nowrap">{SITE_LABELS[issue.site] ?? issue.site}</td>
              <td className={`py-1.5 pr-3 font-semibold ${STATUS_TONE[issue.status]}`}>{STATUS_LABELS[issue.status]}</td>
              <td className={`py-1.5 pr-3 ${PRIORITY_TONE[issue.priority]}`}>{cap(issue.priority)}</td>
              <td className="py-1.5 pr-3">{issue.submittedBy.name}</td>
              <td className="py-1.5 pr-3">{issue.assignedTo?.name ?? '–'}</td>
              <td className="py-1.5 pr-3">{issue.resolvedBy?.name ?? '–'}</td>
              <td className="py-1.5 pr-3">{dateTime.format(new Date(issue.updatedAt))}</td>
            </tr>
          ))}
          {rows.length === 0 ? <tr className="border-t border-[var(--line)]"><td colSpan={9} className="py-4 text-center text-[var(--muted)]">No issues match.</td></tr> : null}
        </tbody>
      </table>
    </div>
  );
}

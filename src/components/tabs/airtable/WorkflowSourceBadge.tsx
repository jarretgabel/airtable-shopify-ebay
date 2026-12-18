import { getWorkflowSourceLabel } from '@/components/tabs/airtable/workflowSourceLabel';

export function WorkflowSourceBadge({ value }: { value: unknown }) {
  const sourceLabel = getWorkflowSourceLabel(value);
  if (!sourceLabel) {
    return <span className="text-xs text-[var(--muted)]/60">-</span>;
  }

  return (
    <span className="inline-flex rounded-full border border-[var(--line)] bg-[var(--panel)] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--muted)]">
      {sourceLabel}
    </span>
  );
}

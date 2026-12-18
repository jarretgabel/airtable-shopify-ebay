import type { ReactNode } from 'react';
import type { AirtableRecord } from '@/types/airtable';
import {
  getParkingLotGroupSubmittedBy,
  getParkingLotItemTitle,
} from '@/components/tabs/airtable/usedGearParkingLotPresentation';
import { WorkflowSourceBadge } from '@/components/tabs/airtable/WorkflowSourceBadge';

interface ParkingLotBatchToggleProps {
  label: string;
  count: number;
  expanded: boolean;
  onToggle: () => void;
}

/** The Group cell of a multi-item submission: shows the count and expands or collapses the batch. */
export function ParkingLotBatchToggle({ label, count, expanded, onToggle }: ParkingLotBatchToggleProps) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={expanded}
      aria-label={`${expanded ? 'Collapse' : 'Expand'} pickup set ${label} (${count} items)`}
      className="inline-flex min-h-[2.25rem] items-center justify-center gap-1 rounded-lg px-1.5 text-xs font-semibold text-[var(--muted)] transition hover:bg-[var(--line)] hover:text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
    >
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className={`h-3 w-3 transition-transform ${expanded ? 'rotate-90' : ''}`}>
        <path d="m7.5 5 5 5-5 5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {count}
    </button>
  );
}

interface ParkingLotCollapsedBatchProps {
  records: AirtableRecord[];
  onExpand: () => void;
  /** A checkbox that selects the whole batch, shown first. */
  selectControl?: ReactNode;
}

/** One summary row standing in for a collapsed multi-item submission. */
export function ParkingLotCollapsedBatch({ records, onExpand, selectControl }: ParkingLotCollapsedBatchProps) {
  const submittedBy = getParkingLotGroupSubmittedBy(records);
  const titles = records.map(getParkingLotItemTitle).filter(Boolean).join(', ');

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
      {selectControl ? <span className="flex w-5 shrink-0 items-center">{selectControl}</span> : null}
      <button
        type="button"
        onClick={onExpand}
        className="shrink-0 rounded font-semibold text-[var(--ink)] underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
      >
        {records.length} items submitted
      </button>
      {submittedBy ? <span className="shrink-0 text-[var(--muted)]">by {submittedBy}</span> : null}
      <WorkflowSourceBadge value={records[0]?.fields['Workflow Source']} />
      {titles ? <span className="min-w-0 flex-1 truncate text-xs text-[var(--muted)]" title={titles}>{titles}</span> : null}
    </div>
  );
}

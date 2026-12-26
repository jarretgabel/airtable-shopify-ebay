import type { ListingRecord } from '@/types/records';
import { getParkingLotItemTitle } from '@/components/tabs/records/usedGearParkingLotPresentation';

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

interface ParkingLotCollapsedItemProps {
  records: ListingRecord[];
  onExpand: () => void;
}

/** The Item cell of a collapsed submission: how many items, with their titles underneath. */
export function ParkingLotCollapsedItem({ records, onExpand }: ParkingLotCollapsedItemProps) {
  const titles = records.map(getParkingLotItemTitle).filter(Boolean).join(', ');

  return (
    <div className="min-w-0">
      <button
        type="button"
        onClick={onExpand}
        className="block max-w-full truncate rounded text-sm font-semibold text-[var(--ink)] underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
      >
        {records.length} items submitted
      </button>
      {titles ? <div className="truncate text-xs text-[var(--muted)]" title={titles}>{titles}</div> : null}
    </div>
  );
}

/** Shown in a collapsed submission's cell when its items have different values. */
export function ParkingLotMixedValue({ values }: { values: string[] }) {
  return <span className="text-xs text-[var(--muted)]" title={[...new Set(values)].join(', ')}>Mixed</span>;
}

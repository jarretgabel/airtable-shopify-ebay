import type { AppPage } from '@/auth/pages';
import { getStageRows } from '@/components/dashboard/DashboardStageBreakdown';
import type { DashboardTargetTab } from '@/components/dashboard/dashboardTabTypes';
import type { UsedGearWorkflowAnalyticsSnapshot } from '@/services/usedGearWorkflowAnalytics';

/**
 * The pipeline as one strip, left to right in the order gear moves: each stage's count, a click opens that queue.
 * Counts come from the same workflow analytics the stage breakdown uses.
 */
export function TodayFlowStrip({
  counts,
  accessiblePages,
  onSelectTab,
}: {
  counts: UsedGearWorkflowAnalyticsSnapshot['statusCounts'];
  accessiblePages: AppPage[];
  onSelectTab: (tab: DashboardTargetTab) => void;
}) {
  const rows = getStageRows(counts).filter((row) => row.label !== 'Stale listings' || row.count > 0);
  if (rows.every((row) => row.count === 0)) return null;

  return (
    <div
      role="list"
      aria-label="Pipeline by stage"
      className="grid overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--panel-soft)] [grid-template-columns:repeat(auto-fit,minmax(7.5rem,1fr))]"
    >
      {rows.map((row) => {
        const target = row.tab && (row.tab === 'shopify' || accessiblePages.includes(row.tab as AppPage)) ? row.tab : undefined;
        const body = (
          <>
            <span className="font-display block text-[2rem] leading-none text-[var(--heading-ink)]">{row.count.toLocaleString()}</span>
            <span className="mt-2 block text-[0.72rem] font-semibold uppercase tracking-[0.1em] text-[var(--muted)]">{row.label}</span>
          </>
        );
        const cellClass = 'relative block border-[var(--line)] px-4 py-4 text-left [&:not(:first-child)]:border-l';
        return target ? (
          <button
            key={row.label}
            type="button"
            role="listitem"
            onClick={() => onSelectTab(target)}
            title={`Open ${row.label}`}
            className={`${cellClass} transition-colors hover:bg-[var(--accent-soft-bg)]`}
          >
            {body}
          </button>
        ) : (
          <div key={row.label} role="listitem" className={cellClass}>{body}</div>
        );
      })}
    </div>
  );
}

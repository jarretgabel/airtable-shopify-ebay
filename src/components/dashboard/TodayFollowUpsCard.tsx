import { useNavigate } from 'react-router-dom';
import { hasFullAccessRole } from '@/auth/roleAccess';
import type { UserRole } from '@/stores/auth/authTypes';
import { CRM_FOLLOW_UPS_PATH } from '@/components/crm/followUpList';
import { useDueFollowUps } from '@/components/crm/useDueFollowUps';

/** Today home: CRM follow-ups due today or late, one line with a way in. Hidden when there are none. */
export function TodayFollowUpsCard({ currentUserRole }: { currentUserRole: UserRole }) {
  const navigate = useNavigate();
  const counts = useDueFollowUps(hasFullAccessRole(currentUserRole));
  if (!counts || counts.total === 0) return null;

  const parts = [
    counts.late > 0 ? `${counts.late} late` : null,
    counts.today > 0 ? `${counts.today} due today` : null,
  ].filter(Boolean);
  const urgent = counts.late > 0;

  return (
    <button
      type="button"
      onClick={() => navigate(CRM_FOLLOW_UPS_PATH)}
      className={`flex w-full flex-wrap items-center justify-between gap-3 rounded-2xl border px-5 py-4 text-left transition-colors hover:bg-[var(--accent-soft-bg)] ${urgent ? 'border-[var(--chip-danger-border)] bg-[var(--chip-danger-bg)]' : 'border-[var(--line)] bg-[var(--panel-soft)]'}`}
    >
      <span className="flex min-w-0 items-center gap-4">
        <span className={`font-display text-[2rem] leading-none ${urgent ? 'text-[var(--chip-danger-ink)]' : 'text-[var(--heading-ink)]'}`}>{counts.total.toLocaleString()}</span>
        <span className="min-w-0">
          <span className="block text-[0.72rem] font-semibold uppercase tracking-[0.1em] text-[var(--muted)]">CRM follow-ups</span>
          <span className="block text-sm text-[var(--ink)]">{parts.join(' · ')}</span>
        </span>
      </span>
      <span className="text-sm font-semibold text-[var(--accent)]">Open follow-ups →</span>
    </button>
  );
}

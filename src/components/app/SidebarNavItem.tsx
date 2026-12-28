import type { ReactNode } from 'react';
import type { AppTab } from '@/components/app/appFrameTypes';
import { TabBadge } from '@/components/app/AppFrameHeaderShared';
import { NavIcon } from '@/components/app/navIcons';
import type { SidebarRow } from '@/components/app/sidebarRows';

export const sidebarItemBase = 'group relative flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-[0.86rem] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-55';
/** Icon with a small name under it, for the narrow strip beside a section's own menu. */
export const sidebarLabeledItem = 'flex-col justify-center !gap-1 !px-0.5 !py-1.5 !text-center !text-[0.62rem] !font-semibold !leading-tight';

export function SidebarNavItem({ tab, collapsed, onSelect, showIcon = true, labeled = false, flush = false, plainCount = false, row, onToggle }: { tab: AppTab; collapsed: boolean; onSelect: (tab: AppTab) => void; showIcon?: boolean; /** Collapsed only: keep a small name under the icon. */ labeled?: boolean; /** No icon and no indent, for a menu that has no icons at all. */ flush?: boolean; /** Show the count as a quiet number: how many there are, not something to act on. */ plainCount?: boolean; row?: SidebarRow; onToggle?: (row: SidebarRow) => void }): ReactNode {
  const badge = row?.rollupBadge ?? tab.badgeCount;
  const toggle = row?.hasChildren && onToggle && !collapsed;
  const tone = tab.active
    ? 'bg-[var(--sidebar-active-bg)] text-[var(--sidebar-active-ink)] before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-full before:bg-[var(--accent)]'
    : row?.childActive
      ? 'text-[var(--sidebar-active-ink)] hover:bg-[var(--sidebar-hover-bg)]'
      : 'text-[var(--sidebar-ink)] hover:bg-[var(--sidebar-hover-bg)] hover:text-[var(--sidebar-active-ink)]';
  const button = (
    <button
      type="button"
      disabled={tab.disabled}
      title={tab.disabledReason ?? (collapsed ? tab.label : undefined)}
      aria-label={tab.label}
      aria-current={tab.active ? 'page' : undefined}
      onClick={() => onSelect(tab)}
      className={`${sidebarItemBase} ${collapsed ? (labeled ? sidebarLabeledItem : 'justify-center px-0') : ''} ${showIcon || flush ? '' : row?.child ? 'py-1.5 pl-[3.25rem] text-[0.82rem]' : 'pl-9'} ${toggle ? 'pr-10' : ''} ${tone}`}
    >
      {showIcon ? <NavIcon page={tab.key} className={`h-[1.1rem] w-[1.1rem] shrink-0 ${tab.active ? 'text-[#f0c99a]' : 'text-[var(--sidebar-icon)]'}`} /> : null}
      {collapsed ? (
        <>
          {labeled ? <span className="w-full break-words">{tab.label}</span> : null}
          {tab.badgeCount ? <span className="absolute right-1.5 top-1 h-2 w-2 rounded-full bg-red-500" aria-hidden="true" /> : null}
        </>
      ) : (
        <>
          <span className="min-w-0 flex-1 truncate">{tab.label}</span>
          {plainCount ? (badge ? <span className="text-xs tabular-nums text-[var(--sidebar-muted)]">{badge.toLocaleString('en-US')}</span> : null) : <TabBadge count={badge} />}
        </>
      )}
    </button>
  );
  if (!toggle || !row) return button;
  // The arrow is its own button: it opens or closes the branch without leaving the page (or closing the phone menu).
  return (
    <div className="relative">
      {button}
      <button
        type="button"
        aria-label={`${row.expanded ? 'Hide' : 'Show'} ${tab.label} pages`}
        aria-expanded={row.expanded}
        onClick={() => onToggle(row)}
        className="absolute inset-y-0 right-1 my-auto flex h-7 w-7 items-center justify-center rounded-md text-[var(--sidebar-muted)] transition-colors hover:bg-[var(--sidebar-hover-bg)] hover:text-[var(--sidebar-active-ink)]"
      >
        <svg viewBox="0 0 24 24" className={`h-3.5 w-3.5 transition-transform ${row.expanded ? 'rotate-90' : ''}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
      </button>
    </div>
  );
}

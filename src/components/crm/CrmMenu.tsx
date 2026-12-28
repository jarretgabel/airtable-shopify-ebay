import { useEffect, type ReactNode } from 'react';
import type { AppTab } from '@/components/app/appFrameTypes';
import { NavIcon } from '@/components/app/navIcons';
import { rowId, sidebarRows } from '@/components/app/sidebarRows';
import { SidebarNavItem } from '@/components/app/SidebarNavItem';
import type { CrmNavSection } from './crmNav';

interface CrmMenuProps {
  sections: CrmNavSection[];
  mobileOpen: boolean;
  onCloseMobile: () => void;
  /** Phones show one menu at a time; this goes back to the main one. */
  onShowMain: () => void;
}

/** The CRM section's menu. It sits beside the main strip on a computer and replaces the main menu on a phone. */
export function CrmMenu({ sections, mobileOpen, onCloseMobile, onShowMain }: CrmMenuProps): ReactNode {
  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onCloseMobile(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [mobileOpen, onCloseMobile]);

  const select = (tab: AppTab) => {
    onCloseMobile();
    tab.onClick();
  };

  return (
    <>
      {mobileOpen ? <button type="button" aria-label="Close CRM menu" className="fixed inset-0 z-40 bg-black/60 md:hidden" onClick={onCloseMobile} data-export-ignore="true" /> : null}
      <aside
        data-export-ignore="true"
        className={`fixed inset-y-0 left-0 z-50 w-64 shrink-0 flex-col border-r border-[var(--sidebar-line)] bg-[var(--sidebar-bg)] text-[var(--sidebar-ink)] md:sticky md:top-0 md:z-20 md:flex md:h-screen md:w-48 lg:w-56 ${mobileOpen ? 'flex' : 'hidden'}`}
      >
        <div className="flex h-16 shrink-0 items-center justify-between gap-2 border-b border-[var(--sidebar-line)] px-5">
          <p className="font-display m-0 text-[1.35rem] leading-none text-[var(--sidebar-active-ink)]">CRM</p>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close CRM menu"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--sidebar-muted)] hover:bg-[var(--sidebar-hover-bg)] hover:text-[var(--sidebar-active-ink)] md:hidden"
          >
            <NavIcon page="close" className="h-5 w-5" />
          </button>
        </div>
        <button
          type="button"
          onClick={onShowMain}
          className="flex shrink-0 items-center gap-2 border-b border-[var(--sidebar-line)] px-5 py-3 text-left text-sm font-semibold text-[var(--sidebar-muted)] hover:text-[var(--sidebar-active-ink)] md:hidden"
        >
          <span aria-hidden="true">‹</span> All of Signal Path
        </button>
        {/* The lead views overlap, so their counts are never added up on a folded Leads row. */}
        <nav aria-label="CRM navigation" className="min-h-0 flex-1 overflow-y-auto px-2 py-3">
          {sections.map((section) => (
            <div key={section.id} className={section.title ? 'mt-4' : ''}>
              {section.title ? <p className="m-0 px-3 pb-1.5 text-[0.68rem] font-bold uppercase tracking-[0.14em] text-[var(--sidebar-muted)]">{section.title}</p> : null}
              <div className="space-y-0.5">
                {sidebarRows(section.tabs).map((row) => (
                  <div key={rowId(row.tab)} className={row.child ? 'ml-3 border-l border-[var(--sidebar-line)] pl-1.5 text-[0.82rem]' : ''}>
                    <SidebarNavItem tab={row.tab} row={{ ...row, child: false, rollupBadge: undefined }} collapsed={false} onSelect={select} showIcon={false} flush plainCount={row.tab.parentId === 'crm-leads'} />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </nav>
      </aside>
    </>
  );
}

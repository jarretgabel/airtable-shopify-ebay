import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AppTab } from '@/components/app/appFrameTypes';
import { TabBadge } from '@/components/app/AppFrameHeaderShared';
import { NavIcon } from '@/components/app/navIcons';
import { SignalPathLockup, SignalPathMark } from '@/components/app/SignalPathLogo';
import { rowId, sidebarRows, type SidebarRow } from '@/components/app/sidebarRows';
import { sidebarItemBase, sidebarLabeledItem, SidebarNavItem } from '@/components/app/SidebarNavItem';
import { useNotificationStore } from '@/stores/notificationStore';

export interface SidebarGroup {
  id: string;
  title: string;
  tabs: AppTab[];
  /** Set when the group has its own menu: clicking the group goes there instead of unfolding it here. */
  onOpen?: () => void;
}

interface AppSidebarProps {
  groups: SidebarGroup[];
  collapsed: boolean;
  mobileOpen: boolean;
  /** A section's own menu is showing beside this one, so this becomes a narrow strip of named icons. */
  strip?: boolean;
  exportDisabled: boolean;
  onToggleCollapsed: () => void;
  onCloseMobile: () => void;
  onExportCurrentPage: () => void;
  onExportAllPages: () => void;
  currentUserLabel: string;
  canManageUsers: boolean;
  onOpenNotifications: () => void;
  onOpenSettings: () => void;
  onOpenUserManagement: () => void;
  onLogout: () => void;
  onOpenSearch?: () => void;
}

function userInitials(userLabel: string): string {
  const parts = (userLabel.split('·')[0] ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
}

export function AppSidebar({
  groups,
  collapsed,
  mobileOpen,
  strip = false,
  exportDisabled,
  onToggleCollapsed,
  onCloseMobile,
  onExportCurrentPage,
  onExportAllPages,
  currentUserLabel,
  canManageUsers,
  onOpenNotifications,
  onOpenSettings,
  onOpenUserManagement,
  onLogout,
  onOpenSearch,
}: AppSidebarProps): ReactNode {
  const unreadCount = useNotificationStore((state) => state.notifications.filter((item) => !item.seen).length);
  const [accountOpen, setAccountOpen] = useState(false);
  const activeGroupId = groups.find((group) => group.tabs.some((tab) => tab.active))?.id;
  const [openGroups, setOpenGroups] = useState<Set<string>>(() => new Set(activeGroupId ? [activeGroupId] : []));
  useEffect(() => {
    if (activeGroupId && activeGroupId !== 'main') setOpenGroups(new Set([activeGroupId]));
  }, [activeGroupId]);
  // Branches the person opened or closed with the arrow. Kept while they move around, so other branches don't snap shut.
  const [toggled, setToggled] = useState<ReadonlyMap<string, boolean>>(() => new Map());
  const toggleRow = (row: SidebarRow) => setToggled((current) => new Map(current).set(rowId(row.tab), !row.expanded));
  const mainGroup = groups.find((group) => group.id === 'main');
  const sections = useMemo(() => {
    const exportTabs: AppTab[] = [
      { key: 'export-page' as AppTab['key'], label: 'Export page as PDF', active: false, disabled: exportDisabled, onClick: onExportCurrentPage },
      { key: 'export-all' as AppTab['key'], label: 'Export full PDF', active: false, disabled: exportDisabled, onClick: onExportAllPages },
    ];
    const others = groups.filter((group) => group.id !== 'main');
    const utilities = others.find((group) => group.id === 'utilities');
    const withExport: SidebarGroup = { id: 'utilities', title: 'Utilities', tabs: [...(utilities?.tabs ?? []), ...exportTabs] };
    return utilities ? others.map((group) => (group.id === 'utilities' ? withExport : group)) : [...others, withExport];
  }, [groups, exportDisabled, onExportCurrentPage, onExportAllPages]);
  const rail = (collapsed || strip) && !mobileOpen;
  const railItem = strip ? sidebarLabeledItem : 'justify-center px-0';
  const [flyout, setFlyout] = useState<{ id: string; top: number } | null>(null);
  const flyoutGroup = flyout ? sections.find((group) => group.id === flyout.id) : undefined;

  useEffect(() => {
    if (!activeGroupId) return;
    setOpenGroups((current) => (current.has(activeGroupId) ? current : new Set(current).add(activeGroupId)));
  }, [activeGroupId]);

  useEffect(() => {
    if (!flyout) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setFlyout(null); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [flyout]);

  useEffect(() => {
    if (!rail) setFlyout(null);
  }, [rail]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onCloseMobile(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [mobileOpen, onCloseMobile]);

  function select(tab: AppTab) {
    setFlyout(null);
    onCloseMobile();
    tab.onClick();
  }

  function toggleGroup(id: string) {
    setOpenGroups((current) => (current.has(id) ? new Set() : new Set([id])));
  }

  return (
    <>
      {mobileOpen ? <button type="button" aria-label="Close navigation" className="fixed inset-0 z-40 bg-black/60 md:hidden" onClick={onCloseMobile} data-export-ignore="true" /> : null}
      <aside
        data-export-ignore="true"
        className={`fixed inset-y-0 left-0 z-50 flex flex-col border-r border-[var(--sidebar-line)] bg-[var(--sidebar-bg)] text-[var(--sidebar-ink)] transition-[width,transform] duration-200 md:sticky md:top-0 md:h-screen md:translate-x-0 ${mobileOpen ? 'translate-x-0' : '-translate-x-full'} ${rail ? (strip ? 'w-64 md:w-[4.75rem]' : 'w-64 md:w-[4.25rem]') : 'w-64'}`}
      >
        <div className="relative flex h-16 shrink-0 items-center justify-between gap-2 border-b border-[var(--sidebar-line)] px-[1.125rem]">
          <span className={`flex min-w-0 flex-1 flex-col overflow-hidden whitespace-nowrap leading-tight transition-opacity duration-150 ${rail ? 'md:pointer-events-none md:opacity-0' : ''}`} aria-hidden={rail ? true : undefined}>
            <SignalPathLockup size="sm" />
          </span>
          {strip ? <SignalPathMark className="absolute inset-0 m-auto hidden h-7 w-7 md:block" /> : <button
            type="button"
            onClick={onToggleCollapsed}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-md text-[var(--sidebar-muted)] outline-none transition-colors hover:bg-[var(--sidebar-hover-bg)] hover:text-[var(--sidebar-active-ink)] focus:outline-none focus-visible:outline-none md:inline-flex"
          >
            <NavIcon page={collapsed ? 'expand' : 'collapse'} className="h-[1.1rem] w-[1.1rem]" />
          </button>}
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--sidebar-muted)] transition-colors hover:bg-[var(--sidebar-hover-bg)] hover:text-[var(--sidebar-active-ink)] focus-visible:outline-2 focus-visible:outline-[var(--sidebar-icon)] md:hidden"
          >
            <NavIcon page="close" className="h-5 w-5" />
          </button>
        </div>

        {onOpenSearch ? (
          <div className="shrink-0 px-2 pt-3">
            <button
              type="button"
              onClick={() => { onCloseMobile(); onOpenSearch(); }}
              aria-label="Search or jump to"
              title={rail ? 'Search (⌘K)' : undefined}
              className={`${sidebarItemBase} border border-[var(--sidebar-line)] bg-[rgba(255,236,210,0.03)] text-[var(--sidebar-muted)] hover:bg-[var(--sidebar-hover-bg)] hover:text-[var(--sidebar-active-ink)] ${rail ? railItem : ''}`}
            >
              <NavIcon page="search" className="h-[1.05rem] w-[1.05rem] shrink-0 text-[var(--sidebar-icon)]" />
              {rail ? (strip ? <span>Search</span> : null) : (
                <>
                  <span className="min-w-0 flex-1 truncate font-normal">Search or jump to…</span>
                  <kbd className="rounded border border-[var(--sidebar-line)] px-1.5 text-[0.66rem] font-medium text-[var(--sidebar-muted)]">⌘K</kbd>
                </>
              )}
            </button>
          </div>
        ) : null}

        <nav aria-label="Main navigation" className="min-h-0 flex-1 space-y-1 overflow-y-auto px-2 py-3">
          {mainGroup ? mainGroup.tabs.map((tab) => <SidebarNavItem key={tab.id ?? tab.key} tab={tab} collapsed={rail} labeled={strip} onSelect={select} />) : null}

          {sections.map((group) => {
            const open = !group.onOpen && openGroups.has(group.id);
            const badge = group.tabs.reduce((sum, tab) => sum + (tab.badgeCount ?? 0), 0);
            if (rail) {
              const groupActive = group.tabs.some((tab) => tab.active);
              return (
                <div key={group.id} className={strip ? '' : 'mt-2 border-t border-[var(--sidebar-line)] pt-2'}>
                  <button
                    type="button"
                    aria-label={group.title}
                    aria-haspopup={group.onOpen ? undefined : 'menu'}
                    aria-expanded={group.onOpen ? undefined : flyout?.id === group.id}
                    title={group.title}
                    onClick={(event) => {
                      if (group.onOpen) { setFlyout(null); group.onOpen(); return; }
                      const top = event.currentTarget.getBoundingClientRect().top;
                      setFlyout((current) => (current?.id === group.id ? null : { id: group.id, top }));
                    }}
                    className={`${sidebarItemBase} ${railItem} ${groupActive ? 'bg-[var(--sidebar-active-bg)] text-[var(--sidebar-active-ink)]' : 'text-[var(--sidebar-ink)] hover:bg-[var(--sidebar-hover-bg)] hover:text-[var(--sidebar-active-ink)]'}`}
                  >
                    <NavIcon page={`group-${group.id}`} className="h-[1.1rem] w-[1.1rem] shrink-0 text-[var(--sidebar-icon)]" />
                    {strip ? <span className="w-full break-words">{group.title}</span> : null}
                    {badge > 0 ? <span className="absolute right-1.5 top-1 h-2 w-2 rounded-full bg-red-500" aria-hidden="true" /> : null}
                  </button>
                </div>
              );
            }
            return (
              <div key={group.id} className="pt-2">
                <button
                  type="button"
                  aria-expanded={group.onOpen ? undefined : open}
                  aria-controls={group.onOpen ? undefined : `sidebar-group-${group.id}`}
                  onClick={() => (group.onOpen ? group.onOpen() : toggleGroup(group.id))}
                  className="flex w-full items-center justify-between rounded-md px-3 py-1.5 text-[0.72rem] font-bold uppercase tracking-[0.13em] text-[var(--sidebar-muted)] transition-colors hover:text-[var(--sidebar-active-ink)]"
                >
                  <span className="inline-flex items-center gap-2"><NavIcon page={`group-${group.id}`} className="h-[1.1rem] w-[1.1rem] shrink-0 text-[var(--sidebar-icon)]" />{group.title}{!open && badge > 0 ? <TabBadge count={badge} /> : null}</span>
                  <span aria-hidden="true" className="text-base leading-none">{group.onOpen ? '›' : open ? '−' : '+'}</span>
                </button>
                {open ? (
                  <div id={`sidebar-group-${group.id}`} className="mt-0.5 space-y-0.5">
                    {sidebarRows(group.tabs, { toggled }).map((row) => <SidebarNavItem key={rowId(row.tab)} tab={row.tab} row={row} collapsed={false} onSelect={select} onToggle={toggleRow} showIcon={false} />)}
                  </div>
                ) : null}
              </div>
            );
          })}
        </nav>

        <div className="shrink-0 space-y-0.5 border-t border-[var(--sidebar-line)] px-2 py-2">
          <button
            type="button"
            aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
            title={rail ? 'Notifications' : undefined}
            onClick={() => { onCloseMobile(); onOpenNotifications(); }}
            className={`${sidebarItemBase} relative text-[var(--sidebar-ink)] hover:bg-[var(--sidebar-hover-bg)] ${rail ? railItem : ''}`}
          >
            <NavIcon page="notifications" className="h-[1.1rem] w-[1.1rem] shrink-0 text-[var(--sidebar-icon)]" />
            {rail ? (
              unreadCount > 0 ? <span className="absolute right-1.5 top-1 h-2 w-2 rounded-full bg-red-500" aria-hidden="true" /> : null
            ) : (
              <>
                <span className="min-w-0 flex-1 truncate">Notifications</span>
                <TabBadge count={unreadCount > 0 ? unreadCount : undefined} />
              </>
            )}
          </button>
          <div className="relative">
            {accountOpen ? (
              <>
                <button type="button" aria-label="Close account menu" className="fixed inset-0 z-40 cursor-default" onClick={() => setAccountOpen(false)} />
                <div
                  role="menu"
                  aria-label="Account menu"
                  className={`absolute z-50 w-56 rounded-xl border border-[var(--sidebar-line)] bg-[var(--sidebar-bg)] p-1.5 shadow-xl ${rail ? 'bottom-0 left-full ml-2' : 'bottom-full left-0 mb-2'}`}
                >
                  <button role="menuitem" type="button" className={`${sidebarItemBase} text-[var(--sidebar-ink)] hover:bg-[var(--sidebar-hover-bg)]`} onClick={() => { setAccountOpen(false); onCloseMobile(); onOpenSettings(); }}>Settings</button>
                  {canManageUsers ? (
                    <button role="menuitem" type="button" className={`${sidebarItemBase} text-[var(--sidebar-ink)] hover:bg-[var(--sidebar-hover-bg)]`} onClick={() => { setAccountOpen(false); onCloseMobile(); onOpenUserManagement(); }}>User Management</button>
                  ) : null}
                  <button role="menuitem" type="button" className={`${sidebarItemBase} text-[var(--sidebar-ink)] hover:bg-[var(--sidebar-hover-bg)]`} onClick={() => { setAccountOpen(false); onLogout(); }}>Log Out</button>
                </div>
              </>
            ) : null}
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={accountOpen}
              aria-label="Open account menu"
              title={rail ? currentUserLabel : undefined}
              onClick={() => setAccountOpen((open) => !open)}
              className={`${sidebarItemBase} text-[var(--sidebar-ink)] hover:bg-[var(--sidebar-hover-bg)] ${rail ? railItem : ''}`}
            >
              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--sidebar-active-bg)] text-[0.66rem] font-bold text-[var(--sidebar-active-ink)]">{userInitials(currentUserLabel)}</span>
              {rail ? null : <span className="min-w-0 flex-1 truncate">{(currentUserLabel.split('·')[0] ?? '').trim() || 'Account'}</span>}
            </button>
          </div>
        </div>
      </aside>
      {rail && flyoutGroup && flyout ? (
        <>
          <button type="button" aria-label="Close menu" className="fixed inset-0 z-40 hidden cursor-default md:block" onClick={() => setFlyout(null)} data-export-ignore="true" />
          <div
            role="menu"
            aria-label={flyoutGroup.title}
            data-export-ignore="true"
            style={{ top: Math.max(8, flyout.top) }}
            className="fixed left-[5rem] z-50 hidden w-56 rounded-xl border border-[var(--sidebar-line)] bg-[var(--sidebar-bg)] p-2 shadow-xl md:block"
          >
            <p className="m-0 px-3 py-1.5 text-[0.68rem] font-bold uppercase tracking-[0.14em] text-[var(--sidebar-muted)]">{flyoutGroup.title}</p>
            {sidebarRows(flyoutGroup.tabs, { showAllChildren: true }).map((row) => <SidebarNavItem key={rowId(row.tab)} tab={row.tab} row={row} collapsed={false} onSelect={select} showIcon={false} />)}
          </div>
        </>
      ) : null}
    </>
  );
}

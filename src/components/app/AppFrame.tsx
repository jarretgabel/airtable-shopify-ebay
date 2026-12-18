import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { SignalPathLockup } from '@/components/app/SignalPathLogo';
import { AppFrameExportOverlay } from '@/components/app/AppFrameExportOverlay';
import { AppSidebar, type SidebarGroup } from '@/components/app/AppSidebar';
import { CommandPalette } from '@/components/app/CommandPalette';
import { openCommandPalette } from '@/components/app/commandPaletteEvents';
import { NavIcon } from '@/components/app/navIcons';
import { CRM_TAB_SET, MARKETING_TAB_SET, type Tab } from '@/app/appNavigation';
import { isCrmPath, isMarketingPath } from '@/app/sectionPaths';
import { MARKETING_CONTENT_PATH, MARKETING_FACTS_PATH } from '@/components/marketing/contentPlan';
import { MARKETING_TOPICS_PATH, MARKETING_VISIBILITY_PATH } from '@/components/marketing/visibility';
import type { AppFrameProps, AppTab } from '@/components/app/appFrameTypes';
import { CRM_FOLLOW_UPS_PATH } from '@/components/crm/followUpList';
import { CRM_VENDORS_PATH } from '@/components/crm/vendors';
import { CRM_INBOX_PATH } from '@/components/crm/inbox';
import { CRM_PIPELINE_PATH } from '@/components/crm/pipeline';
import { CRM_MY_DAY_PATH } from '@/components/crm/MyDayPage';
import { CRM_REVIEWS_PATH } from '@/components/crm/reviewRequests';
import { CRM_REPLIES_PATH } from '@/components/crm/savedReplies';
import { CRM_DUPLICATES_PATH } from '@/components/crm/duplicates';
import { CRM_WANTS_PATH } from '@/components/crm/wantList';
import { CRM_PICKUPS_PATH } from '@/components/crm/pickups';
import { CRM_TRADE_INS_PATH } from '@/components/crm/tradeIns';
import { useDueFollowUps } from '@/components/crm/useDueFollowUps';

const SIDEBAR_COLLAPSED_KEY = 'app.sidebarCollapsed';

export function AppFrame({
  shellRef,
  currentUserLabel,
  tabs,
  intakeTabs,
  listingsTabs,
  postPublishTabs,
  inventoryProcessingTabs,
  postEbayTabs,
  businessTabs,
  utilityTabs,
  exportDisabled,
  onExportCurrentPage,
  onExportAllPages,
  onOpenNotifications,
  onOpenSettings,
  onOpenUserManagement,
  canManageUsers,
  onLogout,
  exportProgress,
  exporting,
  children,
}: AppFrameProps) {
  const [collapsed, setCollapsed] = useState(() => {
    try { return window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1'; } catch { return false; }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const path = location.pathname.replace(/\/+$/, '');
  /** One sidebar entry for a CRM or Marketing sub-page; active only on its own path. */
  const sub = (tab: AppTab, id: string, label: string, to: string, badgeCount?: number, parentId?: string): AppTab => (
    { ...tab, id, label, badgeCount, parentId, active: tab.active && path === to, onClick: () => navigate(to) }
  );
  // Follow-ups rides on the Contacts page permission, so it shows wherever Contacts does.
  // Its badge counts follow-ups due today or late (a refused request shows no badge).
  const hasCrm = (businessTabs ?? []).some((tab) => tab.key === 'people');
  const dueFollowUps = useDueFollowUps(hasCrm);
  // CRM order (Keith, 2026-12-16): My day, Revenue, Pipeline, Contacts, Vendors, Inbox.
  // Split (Keith, "Split them"): deal pages sit under Pipeline, talking-to-people pages under Inbox.
  // Revenue is the old Business → Sales page (same /sales path and `sales` permission), shown only to those who have it.
  const peopleTab = (businessTabs ?? []).find((tab) => CRM_TAB_SET.has(tab.key as Tab));
  const revenueTab = (businessTabs ?? []).find((tab) => tab.key === 'sales');
  const crmTabs: AppTab[] = [
    ...(peopleTab ? [sub(peopleTab, 'crm-my-day', 'My day', CRM_MY_DAY_PATH)] : []),
    ...(revenueTab ? [revenueTab] : []),
    ...(peopleTab ? [
      sub(peopleTab, 'crm-pipeline', 'Pipeline', CRM_PIPELINE_PATH),
      sub(peopleTab, 'crm-wants', 'Want list', CRM_WANTS_PATH, undefined, 'crm-pipeline'),
      sub(peopleTab, 'crm-trade-ins', 'Trade-ins', CRM_TRADE_INS_PATH, undefined, 'crm-pipeline'),
      sub(peopleTab, 'crm-pickups', 'Pickups', CRM_PICKUPS_PATH, undefined, 'crm-pipeline'),
      // Contacts is the page itself: active on the list, the old /people path, duplicates and a contact's profile.
      { ...peopleTab, active: peopleTab.active && (!isCrmPath(path) || path === '/crm/contacts' || path === CRM_DUPLICATES_PATH || path.startsWith('/crm/contacts/')) },
      sub(peopleTab, 'crm-vendors', 'Vendors', CRM_VENDORS_PATH),
      sub(peopleTab, 'crm-inbox', 'Inbox', CRM_INBOX_PATH),
      sub(peopleTab, 'crm-follow-ups', 'Follow-ups', CRM_FOLLOW_UPS_PATH, dueFollowUps?.total || undefined, 'crm-inbox'),
      sub(peopleTab, 'crm-replies', 'Saved replies', CRM_REPLIES_PATH, undefined, 'crm-inbox'),
      sub(peopleTab, 'crm-reviews', 'Reviews', CRM_REVIEWS_PATH, undefined, 'crm-inbox'),
    ] : []),
  ];
  const marketingTabs: AppTab[] = (utilityTabs ?? []).filter((tab) => MARKETING_TAB_SET.has(tab.key as Tab)).flatMap((tab) => (
    tab.key === 'seo'
      ? [
        sub(tab, 'mkt-overview', 'Overview', MARKETING_VISIBILITY_PATH),
        sub(tab, 'mkt-topics', 'Article topics', MARKETING_TOPICS_PATH),
        sub(tab, 'mkt-content', 'Content', MARKETING_CONTENT_PATH),
        sub(tab, 'mkt-facts', 'Facts library', MARKETING_FACTS_PATH),
        { ...tab, active: tab.active && !isMarketingPath(path) },
      ]
      : [tab]
  ));
  const groups: SidebarGroup[] = [
    { id: 'main', title: 'Main', tabs },
    { id: 'crm', title: 'CRM', tabs: crmTabs },
    { id: 'intake', title: 'Intake', tabs: intakeTabs },
    { id: 'processing', title: 'Processing', tabs: inventoryProcessingTabs },
    { id: 'selling', title: 'Selling', tabs: [...listingsTabs, ...postPublishTabs, ...postEbayTabs] },
    { id: 'marketing', title: 'Marketing', tabs: marketingTabs },
    { id: 'utilities', title: 'Utilities', tabs: (utilityTabs ?? []).filter((tab) => !MARKETING_TAB_SET.has(tab.key as Tab)) },
  ].filter((group) => group.tabs.length > 0);

  function toggleCollapsed() {
    setCollapsed((current) => {
      try { window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, current ? '0' : '1'); } catch { /* preference is optional */ }
      return !current;
    });
  }

  return (
    <main
      ref={shellRef}
      className={['dashboard-dark flex min-h-screen text-[var(--ink)]', exporting ? 'cursor-progress' : ''].filter(Boolean).join(' ')}
    >
      <AppSidebar
        groups={groups}
        collapsed={collapsed}
        mobileOpen={mobileOpen}
        exportDisabled={exportDisabled}
        onToggleCollapsed={toggleCollapsed}
        onCloseMobile={() => setMobileOpen(false)}
        onExportCurrentPage={onExportCurrentPage}
        onExportAllPages={onExportAllPages}
        currentUserLabel={currentUserLabel}
        canManageUsers={canManageUsers}
        onOpenNotifications={onOpenNotifications}
        onOpenSettings={onOpenSettings}
        onOpenUserManagement={onOpenUserManagement}
        onLogout={onLogout}
        onOpenSearch={openCommandPalette}
      />
      <CommandPalette groups={groups} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-3 bg-[var(--header-surface)] px-4 backdrop-blur-md md:hidden" data-export-ignore="true">
          <button
            type="button"
            aria-label="Open navigation menu"
            onClick={() => setMobileOpen(true)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--line)] text-[var(--ink)]"
          >
            <NavIcon page="menu" className="h-5 w-5" />
          </button>
          <SignalPathLockup size="sm" byline={false} tone="page" />
          <button type="button" aria-label="Search or jump to" onClick={openCommandPalette} className="ml-auto inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--line)] text-[var(--accent)]"><NavIcon page="search" className="h-5 w-5" /></button>
        </header>
        <section className="mx-auto w-full max-w-[1320px] px-5 pb-28 pt-8 sm:px-8 md:px-10 md:pt-12">
          {exportProgress && <AppFrameExportOverlay exportProgress={exportProgress} />}
          {children}
        </section>
      </div>
    </main>
  );
}

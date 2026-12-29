import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { SignalPathLockup } from '@/components/app/SignalPathLogo';
import { AppFrameExportOverlay } from '@/components/app/AppFrameExportOverlay';
import { AppSidebar, type SidebarGroup } from '@/components/app/AppSidebar';
import { CommandPalette } from '@/components/app/CommandPalette';
import { openCommandPalette } from '@/components/app/commandPaletteEvents';
import { NavIcon } from '@/components/app/navIcons';
import { CRM_TAB_SET, MARKETING_TAB_SET, type Tab } from '@/app/appNavigation';
import { isMarketingPath } from '@/app/sectionPaths';
import { MARKETING_CONTENT_PATH, MARKETING_FACTS_PATH } from '@/components/marketing/contentPlan';
import { MARKETING_TOPICS_PATH, MARKETING_VISIBILITY_PATH } from '@/components/marketing/visibility';
import type { AppFrameProps, AppTab } from '@/components/app/appFrameTypes';
import { CrmMenu } from '@/components/crm/CrmMenu';
import { buildCrmNav, crmPages, isInCrm } from '@/components/crm/crmNav';
import { CRM_DEALS_PATH } from '@/components/crm/deals';
import { CRM_LEADS_PATH } from '@/components/crm/leads';
import { useDueFollowUps } from '@/components/crm/useDueFollowUps';
import { useCrmLeadCountsStore } from '@/stores/crmLeadCountsStore';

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
  /** One sidebar entry for a Marketing sub-page; active only on its own path. */
  const sub = (tab: AppTab, id: string, label: string, to: string): AppTab => (
    { ...tab, id, label, badgeCount: undefined, active: tab.active && path === to, onClick: () => navigate(to) }
  );
  // Follow-ups rides on the Contacts page permission, so it shows wherever Contacts does.
  // Its badge counts follow-ups due today or late (a refused request shows no badge).
  const hasCrm = (businessTabs ?? []).some((tab) => tab.key === 'people');
  const dueFollowUps = useDueFollowUps(hasCrm);
  // The CRM has its own menu (#59): clicking CRM opens it beside the main one, which narrows to a strip of icons.
  // Revenue is the old Business → Sales page (same /sales path and `sales` permission), shown only to those who have it.
  const leadCounts = useCrmLeadCountsStore((state) => state.counts);
  const crmSections = buildCrmNav({
    peopleTab: (businessTabs ?? []).find((tab) => CRM_TAB_SET.has(tab.key as Tab)),
    revenueTab: (businessTabs ?? []).find((tab) => tab.key === 'sales'),
    path,
    search: location.search,
    navigate,
    dueFollowUps: dueFollowUps?.total,
    leadCounts,
  });
  // Without CRM access only Revenue is left, so it sits in a plain Business group with no CRM menu.
  const inCrm = hasCrm && isInCrm(crmSections);
  /** Phones show one menu at a time; true while someone in the CRM has gone back to the main one. */
  const [mobileMain, setMobileMain] = useState(false);
  const openCrm = () => {
    setMobileMain(false);
    if (!inCrm) navigate(CRM_LEADS_PATH);
  };
  const closeMobile = () => { setMobileOpen(false); setMobileMain(false); };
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
    hasCrm
      ? { id: 'crm', title: 'CRM', tabs: crmPages(crmSections), onOpen: openCrm }
      : { id: 'business', title: 'Business', tabs: crmPages(crmSections) },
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
        mobileOpen={mobileOpen && (!inCrm || mobileMain)}
        strip={inCrm}
        exportDisabled={exportDisabled}
        onToggleCollapsed={toggleCollapsed}
        onCloseMobile={closeMobile}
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
      {inCrm ? <CrmMenu sections={crmSections} mobileOpen={mobileOpen && !mobileMain} onCloseMobile={closeMobile} onShowMain={() => setMobileMain(true)} /> : null}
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
        <section className={`mx-auto w-full px-5 pb-28 pt-8 sm:px-8 md:pt-12 ${path.startsWith(`${CRM_LEADS_PATH}/`) || path.startsWith(CRM_DEALS_PATH) ? 'max-w-[1600px] md:px-6 xl:px-8' : 'max-w-[1320px] md:px-10'}`}>
          {exportProgress && <AppFrameExportOverlay exportProgress={exportProgress} />}
          {children}
        </section>
      </div>
    </main>
  );
}

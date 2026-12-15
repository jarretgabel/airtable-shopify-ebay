import { useEffect, useRef, useState } from 'react';
import type { Tab } from '@/app/appNavigation';
import { AppTabContent } from '@/app/AppTabContent';
import { useAppData } from '@/app/useAppData';
import { useAppNavigationHandlers } from '@/app/useAppNavigationHandlers';
import type { AppRouteState } from '@/app/useAppRouteState';
import { useAppShellControls } from '@/app/useAppShellControls';
import { useActionGuidanceNotifications } from '@/app/useActionGuidanceNotifications';
import { useEbayListingNotifications } from '@/app/useEbayListingNotifications';
import { useUsedGearWorkflowNotifications } from '@/app/useUsedGearWorkflowNotifications';
import { displayValue, hasValue, recordTitle } from '@/app/appNavigation';
import { AppFrame } from '@/components/app/AppFrame';
import { AssistantChat } from '@/components/assistant/AssistantChat';
import { RequiredPasswordChangeModal } from '@/components/auth/RequiredPasswordChangeModal';
import { isDeveloperRole } from '@/auth/roleAccess';
import type { AppPage } from '@/auth/pages';
import { checkOptionalEnv, requireEnv } from '@/config/runtimeEnv';
import { getLocalAppApiRoutingWarning } from '@/services/app-api/flags';
import {
  applyThemeToDocument,
  loadThemePreference,
  resolveTheme,
  saveThemePreference,
} from '@/services/themePreference';
import { createEmptyUsedGearWorkflowNotificationSummary } from '@/services/usedGearQueue';
import { trackWorkflowEvent } from '@/services/workflowAnalytics';
import { useAppUIStore } from '@/stores/appUIStore';
import { useAuthStore } from '@/stores/auth/authStore';
import type { AppUser } from '@/stores/auth/authTypes';
import { useThemeStore } from '@/stores/themeStore';
import { useNotificationStore } from '@/stores/notificationStore';
import { useApprovalStore } from '@/stores/approvalStore';
import { useNavigate } from 'react-router-dom';

interface AuthenticatedAppShellProps {
  currentUser: AppUser;
  users: AppUser[];
  accessiblePages: AppPage[];
  canAccessPage: (page: AppPage) => boolean;
  logout: () => void;
  requiresPasswordChange: boolean;
  routeState: AppRouteState;
}

export function AuthenticatedAppShell({
  currentUser,
  users,
  accessiblePages,
  canAccessPage,
  logout,
  requiresPasswordChange,
  routeState,
}: AuthenticatedAppShellProps) {
  const shopifyStoreDomain = requireEnv('VITE_SHOPIFY_STORE_DOMAIN');
  const navigate = useNavigate();
  const {
    normalizedPath,
    manualIntakeMode,
    jotformReviewGroupId,
    jotformReviewRecordId,
    jotformDirectoryRecordId,
    parkingLotArrivalGroupId,
    parkingLotArrivalRecordId,
    trashReviewGroupId,
    trashReviewRecordId,
    manualIntakeRecordId,
    testingRecordId,
    photosRecordId,
    inventoryRecordId,
    inventoryPriceEditorRecordId,
    listingsRecordId,
    postPublishRecordId,
    soldReadyListingsRecordId,
    shippedListingsRecordId,
    shopifyListingsRecordId,
    ebayListingsRecordId,
    userRecordId,
    activeTab,
  } = routeState;

  const exportingPdf = useAppUIStore((s) => s.exportingPdf);
  const dashboardRefreshing = useAppUIStore((s) => s.dashboardRefreshing);
  const exportProgress = useAppUIStore((s) => s.exportProgress);
  const setExportingPdf = useAppUIStore((s) => s.setExportingPdf);
  const setDashboardRefreshing = useAppUIStore((s) => s.setDashboardRefreshing);
  const setExportProgress = useAppUIStore((s) => s.setExportProgress);
  const completeRequiredPasswordChange = useAuthStore((state) => state.completeRequiredPasswordChange);
  const clearNotifications = useNotificationStore((state) => state.clear);
  const applyCurrentUserPreferences = useNotificationStore((state) => state.applyCurrentUserPreferences);
  const themeMode = useThemeStore((state) => state.mode);
  const setThemeMode = useThemeStore((state) => state.setMode);
  const [workflowNotificationSummary, setWorkflowNotificationSummary] = useState(createEmptyUsedGearWorkflowNotificationSummary);
  const shellRef = useRef<HTMLElement>(null);
  const {
    navigateToTab,
    navigateToPath,
    navigateToInventorySection,
    navigateToParkingLotPendingReviewGroup,
    navigateToManualIntake,
    navigateToCreateIntakeItem,
    navigateToManualIntakeForm,
    navigateToTestingForm,
    navigateToPhotosForm,
    navigateToInventoryRecord,
    navigateToInventoryPriceEditor,
    navigateToUsedGearOperationalRecord,
    navigateToInventoryList,
    navigateToInventoryWorkflowView,
    navigateToInventoryPostPublishBucket,
    navigateToListingsRecord,
    navigateToPostPublishRecord,
    navigateToSoldReadyListingRecord,
    navigateToShippedListingRecord,
    navigateToListingsList,
    navigateToShopifyRecord,
    navigateToShopifyList,
    navigateToEbayRecord,
    navigateToEbayList,
    navigateToUserRecord,
    navigateToUsersList,
    handleLogout,
  } = useAppNavigationHandlers(navigate, logout);

  const appDataEnabled = Boolean(currentUser) && normalizedPath !== '/login' && normalizedPath !== '/reset-password';
  const { airtable, shopify, market, ebay, approval, shopifyApproval, combinedListingsReadyForPublishing, usedGearWorkflowDashboardTargets, usedGearWorkflowAnalytics, usedGearWorkflowPostPublish, jotform, metrics, visibleTabs, aiProvider, adminCount, runtimeFeatures } = useAppData({
    enabled: appDataEnabled,
    activeTab,
    canAccessPage,
    currentUserName: currentUser.name,
    users,
  });
  const { onRefresh, onExportCurrentPage, onExportAllPages, tabs, intakeNavTabs, listingsNavTabs, postPublishNavTabs, inventoryProcessingNavTabs, postEbayNavTabs, businessNavTabs, utilityNavTabs } = useAppShellControls({
    activeTab,
    visibleTabs,
    workflowInventoryBadgeCount: workflowNotificationSummary.workflowQueueBadgeCount,
    listingsBadgeCount: combinedListingsReadyForPublishing.count,
    runtimeFeatures,
    exportingPdf,
    dashboardRefreshing,
    setExportingPdf,
    setDashboardRefreshing,
    setExportProgress,
    canAccessPage: canAccessPage as (tab: Tab) => boolean,
    shellRef,
    navigateToTab,
    navigateToUsersList,
    airtableRefetch: airtable.refetch,
    shopifyRefetch: shopify.refetch,
    jotformRefetch: jotform.refetch,
    ebayRefetch: ebay.refetch,
    approvalRefetch: approval.refetch,
    shopifyApprovalRefetch: shopifyApproval.refetch,
    usedGearWorkflowAnalyticsRefetch: usedGearWorkflowAnalytics.refetch,
    usedGearWorkflowPostPublishRefetch: usedGearWorkflowPostPublish.refetch,
    sharkSearch: market.search,
    currentSlug: market.currentSlug,
    atLoading: airtable.loading,
    spLoading: shopify.loading,
    jfLoading: jotform.loading,
  });

  useActionGuidanceNotifications({
    canAccessPage: canAccessPage as (tab: Tab) => boolean,
    navigateToTab,
    navigateToInventoryPostPublishBucket,
    onRefresh,
    approvalPending: approval.pending,
    shopifyApprovalPending: shopifyApproval.pending,
    ebayAuthenticated: ebay.authenticated,
    workflowPostPublishStaleListingCount: usedGearWorkflowPostPublish.staleListingCount,
    workflowPostPublishSoldReadyCount: usedGearWorkflowPostPublish.soldReadyCount,
    atError: airtable.error,
    workflowError: usedGearWorkflowPostPublish.error,
    spError: shopify.error,
    jfError: jotform.error,
    ebayError: ebay.error,
  });

  useEbayListingNotifications({
    enabled: appDataEnabled,
    canAccessPage: canAccessPage as (tab: Tab) => boolean,
    offers: ebay.offers,
    navigateToEbayRecord,
  });

  useUsedGearWorkflowNotifications({
    currentUser,
    canAccessPage: canAccessPage as (tab: Tab) => boolean,
    navigateToTab,
    navigateToPath,
    navigateToInventorySection,
    navigateToUsedGearOperationalRecord,
    navigateToListingsRecord,
    enabled: appDataEnabled,
    onSummaryChange: setWorkflowNotificationSummary,
  });

  useEffect(() => {
    setThemeMode(loadThemePreference(currentUser.id));
  }, [currentUser.id, setThemeMode]);

  useEffect(() => {
    applyThemeToDocument(resolveTheme(themeMode));
    // Remember this device's theme (no user id) so signed-out screens keep it.
    saveThemePreference(themeMode);
    if (themeMode !== 'system' || typeof window.matchMedia !== 'function') return undefined;
    const query = window.matchMedia('(prefers-color-scheme: light)');
    const onChange = () => applyThemeToDocument(resolveTheme('system'));
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, [themeMode]);

  useEffect(() => {
    clearNotifications();
    applyCurrentUserPreferences();
  }, [applyCurrentUserPreferences, clearNotifications, currentUser.id]);

  useEffect(() => {
    trackWorkflowEvent('tab_viewed', {
      tab: activeTab,
      userId: currentUser.id,
      role: currentUser.role,
    });
  }, [activeTab, currentUser.id, currentUser.role]);

  const combinedListingsPrefetchKeyRef = useRef('');
  const canAccessListings = canAccessPage('listings');

  useEffect(() => {
    if (!appDataEnabled || activeTab === 'listings' || activeTab === 'post-publish' || !canAccessListings || !runtimeFeatures.approvalCombined.available) {
      return;
    }

    const tableReference = checkOptionalEnv('VITE_AIRTABLE_COMBINED_LISTINGS_TABLE_REF').trim();
    if (!tableReference) {
      return;
    }

    const tableNameRaw = checkOptionalEnv('VITE_AIRTABLE_COMBINED_LISTINGS_TABLE_NAME').trim();
    const tableName = tableNameRaw.length > 0 ? tableNameRaw : undefined;
    const prefetchKey = `${activeTab}:${tableReference}:${tableName ?? ''}`;
    if (combinedListingsPrefetchKeyRef.current === prefetchKey) {
      return;
    }

    combinedListingsPrefetchKeyRef.current = prefetchKey;
    const timeoutId = window.setTimeout(() => {
      void useApprovalStore.getState().loadRecords(tableReference, tableName, false);
    }, 700);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [activeTab, appDataEnabled, canAccessListings, runtimeFeatures.approvalCombined.available]);

  const showRequiredPasswordModal = requiresPasswordChange;
  const localApiRoutingWarning = import.meta.env.DEV && isDeveloperRole(currentUser.role)
    ? getLocalAppApiRoutingWarning()
    : null;

  return (
    <>
      <div aria-hidden={showRequiredPasswordModal} className={showRequiredPasswordModal ? 'pointer-events-none select-none blur-[1.5px]' : ''}>
        <AppFrame
          shellRef={shellRef}
          currentUserLabel={`${currentUser.name} · ${currentUser.role}`}
          tabs={tabs}
          intakeTabs={intakeNavTabs}
          listingsTabs={listingsNavTabs}
          postPublishTabs={postPublishNavTabs}
          inventoryProcessingTabs={inventoryProcessingNavTabs}
          postEbayTabs={postEbayNavTabs}
          businessTabs={businessNavTabs}
          utilityTabs={utilityNavTabs}
          exportDisabled={exportingPdf}
          onExportCurrentPage={onExportCurrentPage}
          onExportAllPages={onExportAllPages}
          onOpenNotifications={() => navigateToTab('notifications')}
          onOpenSettings={() => navigate('/account/settings')}
          onOpenUserManagement={() => navigateToTab('users')}
          canManageUsers={currentUser.role === 'admin' || currentUser.role === 'owner'}
          onLogout={handleLogout}
          exportProgress={exportingPdf ? exportProgress : null}
          exporting={exportingPdf}
        >
          {localApiRoutingWarning && (
            <section className="mb-5 rounded-[1.15rem] border border-amber-500/35 bg-amber-950/25 px-4 py-4 text-[var(--chip-warning-ink)] shadow-[0_14px_34px_rgba(120,53,15,0.18)]">
              <p className="m-0 text-[0.72rem] font-bold uppercase tracking-[0.12em] text-[var(--chip-warning-ink)]">Local API override active</p>
              <p className="mt-2 text-sm leading-6 text-[var(--chip-warning-ink)]">
                Localhost is pinned to the local app API and Lambda handlers on /api, so the configured remote API base URL is being ignored in this session.
              </p>
              <p className="mt-2 text-xs leading-5 text-[var(--chip-warning-ink)]">
                Configured value: {localApiRoutingWarning.configuredBaseUrl}
              </p>
            </section>
          )}
          <AppTabContent
            activeTab={activeTab}
            manualIntakeMode={manualIntakeMode}
            jotformReviewGroupId={jotformReviewGroupId}
            jotformReviewRecordId={jotformReviewRecordId}
            jotformDirectoryRecordId={jotformDirectoryRecordId}
            parkingLotArrivalGroupId={parkingLotArrivalGroupId}
            parkingLotArrivalRecordId={parkingLotArrivalRecordId}
            trashReviewGroupId={trashReviewGroupId}
            trashReviewRecordId={trashReviewRecordId}
            manualIntakeRecordId={manualIntakeRecordId}
            testingRecordId={testingRecordId}
            photosRecordId={photosRecordId}
            inventoryRecordId={inventoryRecordId}
            inventoryPriceEditorRecordId={inventoryPriceEditorRecordId}
            listingsRecordId={listingsRecordId}
            postPublishRecordId={postPublishRecordId}
            soldReadyListingsRecordId={soldReadyListingsRecordId}
            shippedListingsRecordId={shippedListingsRecordId}
            shopifyListingsRecordId={shopifyListingsRecordId}
            ebayListingsRecordId={ebayListingsRecordId}
            userRecordId={userRecordId}
            navigateToInventoryRecord={navigateToInventoryRecord}
            navigateToInventoryPriceEditor={navigateToInventoryPriceEditor}
            navigateToUsedGearOperationalRecord={navigateToUsedGearOperationalRecord}
            navigateToInventoryList={navigateToInventoryList}
            navigateToInventoryWorkflowView={navigateToInventoryWorkflowView}
            navigateToInventoryPostPublishBucket={navigateToInventoryPostPublishBucket}
            navigateToPath={navigateToPath}
            navigateToManualIntake={navigateToManualIntake}
            navigateToCreateIntakeItem={navigateToCreateIntakeItem}
            navigateToManualIntakeForm={navigateToManualIntakeForm}
            navigateToTestingForm={navigateToTestingForm}
            navigateToPhotosForm={navigateToPhotosForm}
            navigateToListingsRecord={navigateToListingsRecord}
            navigateToPostPublishRecord={navigateToPostPublishRecord}
            navigateToSoldReadyListingRecord={navigateToSoldReadyListingRecord}
            navigateToShippedListingRecord={navigateToShippedListingRecord}
            navigateToListingsList={navigateToListingsList}
            navigateToShopifyRecord={navigateToShopifyRecord}
            navigateToShopifyList={navigateToShopifyList}
            navigateToEbayRecord={navigateToEbayRecord}
            navigateToEbayList={navigateToEbayList}
            navigateToUserRecord={navigateToUserRecord}
            navigateToUsersList={navigateToUsersList}
            navigateToTab={navigateToTab}
            navigateToParkingLotPendingReviewGroup={navigateToParkingLotPendingReviewGroup}
            runtimeFeatures={runtimeFeatures}
            metrics={metrics}
            accessiblePages={accessiblePages as Tab[]}
            currentUserRole={currentUser.role}
            currentUserName={currentUser.name}
            aiProvider={aiProvider}
            usersCount={users.length}
            adminCount={adminCount}
            nonEmptyListings={airtable.nonEmptyListings}
            displayValue={displayValue}
            hasValue={hasValue}
            recordTitle={recordTitle}
            airtableRefetch={airtable.refetch}
            atLoading={airtable.loading}
            atError={airtable.error}
            products={shopify.products}
            workflowListedSkus={shopify.workflowListedSkus}
            storeDomain={shopifyStoreDomain}
            spLoading={shopify.loading}
            spError={shopify.error}
            jfSubmissions={jotform.submissions}
            jfLoading={jotform.loading}
            jfPolling={jotform.polling}
            jfError={jotform.error}
            jfRefetch={jotform.refetch}
            jfLastUpdated={jotform.lastUpdated}
            jfFreshCount={jotform.freshCount}
            jfClearFresh={jotform.clearFresh}
            approvalLoading={approval.loading}
            approvalError={approval.error}
            approvalTotal={approval.total}
            approvalApproved={approval.approved}
            approvalPending={approval.pending}
            shopifyApprovalLoading={shopifyApproval.loading}
            shopifyApprovalError={shopifyApproval.error}
            shopifyApprovalTotal={shopifyApproval.total}
            shopifyApprovalApproved={shopifyApproval.approved}
            shopifyApprovalPending={shopifyApproval.pending}
            workflowDashboardTargets={usedGearWorkflowDashboardTargets}
            workflowAnalytics={usedGearWorkflowAnalytics}
            workflowPostPublishLoading={usedGearWorkflowPostPublish.loading}
            workflowPostPublishError={usedGearWorkflowPostPublish.error}
            workflowActiveListingCount={usedGearWorkflowPostPublish.activeListingCount}
            workflowStaleListingCount={usedGearWorkflowPostPublish.staleListingCount}
            workflowStaleListingMineCount={usedGearWorkflowPostPublish.staleListingMineCount}
            workflowStaleListingUnassignedCount={usedGearWorkflowPostPublish.staleListingUnassignedCount}
            workflowSoldReadyCount={usedGearWorkflowPostPublish.soldReadyCount}
            workflowSoldReadyMineCount={usedGearWorkflowPostPublish.soldReadyMineCount}
            workflowSoldReadyUnassignedCount={usedGearWorkflowPostPublish.soldReadyUnassignedCount}
            workflowShippedCount={usedGearWorkflowPostPublish.shippedCount}
            ebayAuthenticated={ebay.authenticated}
            ebayRestoringSession={ebay.restoringSession}
            ebayLoading={ebay.loading}
            ebayError={ebay.error}
            ebayRuntimeConfig={ebay.runtimeConfig}
            ebayInventoryItems={ebay.inventoryItems}
            ebayOffers={ebay.offers}
            ebayRecentListings={ebay.recentListings}
            ebayTotal={ebay.total}
            ebayPublishedCount={ebay.publishedCount}
            ebayDraftCount={ebay.draftCount}
            ebayRefetch={ebay.refetch}
            sharkLoading={market.loading}
            sharkError={market.error}
            sharkListings={market.listings}
            sharkSearch={market.search}
            currentSlug={market.currentSlug}
          />
        </AppFrame>
        {!showRequiredPasswordModal && <AssistantChat userId={String(currentUser.id)} role={currentUser.role} />}
      </div>

      {showRequiredPasswordModal && (
        <RequiredPasswordChangeModal
          userName={currentUser.name}
          onSubmit={completeRequiredPasswordChange}
          onLogout={handleLogout}
        />
      )}
    </>
  );
}

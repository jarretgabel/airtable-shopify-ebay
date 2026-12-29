import { useEffect } from 'react';
import { isCrmPath, isMarketingPath } from './sectionPaths';
import { Tab, TAB_PATHS, isTab } from './appNavigation';

/** The old Manual Intake list, now the Parking Lot filtered by source (manual items start accepted). Quote Requests has its own page (#30). */
export const LEGACY_INTAKE_LIST_REDIRECTS: Record<string, string> = {
  '/manual-intake': '/parking-lot?workflowParkingLotSource=Manual+Entry',
};

/** Quote Requests used to live at /jotform. Old links keep their record id, filters and hash. */
function resolveLegacyQuoteRequestPath(normalizedPath: string, search: string, hash: string): string | null {
  const match = normalizedPath.match(/^\/jotform(\/[^/]+)?$/);
  return match ? `/quote-requests${match[1] ?? ''}${search}${hash}` : null;
}

interface UseAuthRouteGuardInput {
  authReady: boolean;
  currentUser: unknown;
  requiresPasswordChange: boolean;
  isLoginPath: boolean;
  isResetPasswordPath: boolean;
  normalizedPath: string;
  search?: string;
  hash?: string;
  firstAccessibleTab: Tab;
  canAccessPage: (tab: Tab) => boolean;
  navigate: (to: string, options?: { replace?: boolean }) => void;
}

export function useAuthRouteGuard({
  authReady,
  currentUser,
  requiresPasswordChange,
  isLoginPath,
  isResetPasswordPath,
  normalizedPath,
  search = '',
  hash = '',
  firstAccessibleTab,
  canAccessPage,
  navigate,
}: UseAuthRouteGuardInput): void {
  useEffect(() => {
    if (!authReady) {
      return;
    }

    if (!currentUser) {
      if (!isLoginPath && !isResetPasswordPath) {
        navigate('/login', { replace: true });
      }
      return;
    }

    if (isLoginPath || isResetPasswordPath || normalizedPath === '/') {
      navigate(TAB_PATHS[firstAccessibleTab], { replace: true });
      return;
    }

    const legacyIntakeListRedirect = LEGACY_INTAKE_LIST_REDIRECTS[normalizedPath];
    if (legacyIntakeListRedirect) {
      navigate(legacyIntakeListRedirect, { replace: true });
      return;
    }

    // The old People page is now CRM Contacts.
    if (normalizedPath === '/people') {
      navigate(`/crm/contacts${search}${hash}`, { replace: true });
      return;
    }

    const legacyQuoteRequestPath = resolveLegacyQuoteRequestPath(normalizedPath, search, hash);
    if (legacyQuoteRequestPath) {
      navigate(legacyQuoteRequestPath, { replace: true });
      return;
    }

    const isKnownTabPath = isTab(normalizedPath.slice(1));
    const isJotformReviewRecordPath = /^\/parking-lot\/(?!group\/|arrival\/|review\/)[^/]+$/.test(normalizedPath);
    const isParkingLotArrivalRecordPath = /^\/parking-lot\/arrival\/[^/]+$/.test(normalizedPath);
    const isParkingLotArrivalGroupPath = /^\/parking-lot\/arrival\/group\/[^/]+$/.test(normalizedPath);
    const isTrashReviewGroupPath = /^\/trash-review\/group\/[^/]+$/.test(normalizedPath);
    const isTrashReviewRecordPath = /^\/trash-review\/review\/[^/]+$/.test(normalizedPath);
    const isCreateIntakeItemPath = normalizedPath === '/create-intake-item';
    const isManualIntakeDetailPath = /^\/manual-intake\/[^/]+$/.test(normalizedPath);
    const isJotformAuditPath = normalizedPath === '/jotform-audit';
    const isJotformDirectoryPath = normalizedPath === '/quote-requests';
    const isJotformDirectoryDetailPath = /^\/quote-requests\/[^/]+$/.test(normalizedPath);
    const isTestingDetailPath = /^\/testing\/[^/]+$/.test(normalizedPath);
    const isPhotosDetailPath = /^\/photography\/[^/]+$/.test(normalizedPath);
    const isInventoryPriceEditorPath = /^\/workflow-hub\/price\/[^/]+$/.test(normalizedPath);
    const isInventoryManualIntakePath = normalizedPath === '/manual-intake';
    const isInventoryDetailPath = /^\/workflow-hub\/[^/]+$/.test(normalizedPath);
    const isListingsDetailPath = /^\/listings\/[^/]+$/.test(normalizedPath);
    const isPostPublishDetailPath = /^\/post-publish\/[^/]+$/.test(normalizedPath);
    const isSoldReadyListingsDetailPath = /^\/sold-ready\/[^/]+$/.test(normalizedPath);
    const isCompletedShipmentsDetailPath = /^\/completed-shipments\/[^/]+$/.test(normalizedPath);
    const isEbayListingsDetailPath = /^\/ebay\/(?!listings$)[^/]+$/.test(normalizedPath);
    const isShopifyProductsDetailPath = /^\/shopify\/(?!products$)[^/]+$/.test(normalizedPath);
    const isUserDetailPath = /^\/account\/users\/[^/]+$/.test(normalizedPath);
    const isKnownSubPath =
      normalizedPath === '/workflow-hub' ||
      isInventoryPriceEditorPath ||
      isInventoryManualIntakePath ||
      isCreateIntakeItemPath ||
      isManualIntakeDetailPath ||
      isJotformAuditPath ||
      isJotformDirectoryPath ||
      isJotformDirectoryDetailPath ||
      isInventoryDetailPath ||
      normalizedPath === '/listings' ||
      isListingsDetailPath ||
      isSoldReadyListingsDetailPath ||
      normalizedPath === '/post-publish' ||
      isPostPublishDetailPath ||
      normalizedPath === '/completed-shipments' ||
      isCompletedShipmentsDetailPath ||
      normalizedPath === '/ebay' ||
      isEbayListingsDetailPath ||
      normalizedPath === '/trash-review' ||
      isTrashReviewGroupPath ||
      isTrashReviewRecordPath ||
      normalizedPath === '/workflow/testing' ||
      normalizedPath === '/workflow/photography' ||
      normalizedPath === '/parking-lot' ||
      /^\/parking-lot\/group\/[^/]+$/.test(normalizedPath) ||
      isParkingLotArrivalGroupPath ||
      isJotformReviewRecordPath ||
      isParkingLotArrivalRecordPath ||
      normalizedPath === '/testing' ||
      isTestingDetailPath ||
      normalizedPath === '/photography' ||
      isPhotosDetailPath ||
      normalizedPath === '/shopify' ||
      isShopifyProductsDetailPath ||
      normalizedPath === '/account/settings' ||
      normalizedPath === '/account/notifications' ||
      normalizedPath === '/workflow-guide/edit' ||
      normalizedPath === '/workflow-guide' ||
      normalizedPath === '/account/users' ||
      isCrmPath(normalizedPath) ||
      isMarketingPath(normalizedPath) ||
      isUserDetailPath;
    if (!isKnownTabPath && !isKnownSubPath) {
      navigate(TAB_PATHS[firstAccessibleTab], { replace: true });
      return;
    }

    const requestedTab: Tab | null =
        normalizedPath === '/listings' || isListingsDetailPath
          ? 'listings'
        : normalizedPath === '/post-publish' || isPostPublishDetailPath || isSoldReadyListingsDetailPath
          ? 'post-publish'
        : normalizedPath === '/completed-shipments' || isCompletedShipmentsDetailPath
          ? 'archive'
        : normalizedPath === '/ebay' || isEbayListingsDetailPath
            ? 'ebay'
            : normalizedPath === '/shopify' || isShopifyProductsDetailPath
              ? 'shopify'
                : normalizedPath === '/trash-review' || isTrashReviewGroupPath || isTrashReviewRecordPath
                  ? 'trash-review'
                : normalizedPath === '/workflow/testing'
                  ? 'testing-queue'
                : normalizedPath === '/workflow/photography'
                  ? 'photography-queue'
              : normalizedPath === '/parking-lot' || /^\/parking-lot\/group\/[^/]+$/.test(normalizedPath) || isParkingLotArrivalGroupPath || /^\/parking-lot\/review\/[^/]+$/.test(normalizedPath) || isJotformReviewRecordPath || isParkingLotArrivalRecordPath
                ? 'parking-lot'
              : isInventoryManualIntakePath
                ? 'manual-intake'
              : isCreateIntakeItemPath
                ? 'create-intake-item'
              : isManualIntakeDetailPath
                ? 'manual-intake'
              : isJotformAuditPath
                ? 'jotform-audit'
              : isJotformDirectoryPath || isJotformDirectoryDetailPath
                ? 'jotform'
              : normalizedPath === '/testing'
                ? 'testing-queue'
              : isTestingDetailPath
                ? 'testing'
              : normalizedPath === '/photography'
                ? 'photography-queue'
              : isPhotosDetailPath
                ? 'photos'
              : normalizedPath === '/workflow-hub' || isInventoryPriceEditorPath || isInventoryDetailPath
                ? 'inventory'
              : normalizedPath === '/account/settings'
                ? 'settings'
                : normalizedPath === '/account/notifications'
                  ? 'notifications'
                  : normalizedPath === '/workflow-guide/edit'
                    ? 'workflow-guide-editor'
                  : normalizedPath === '/workflow-guide'
                    ? 'workflow-guide'
                  : normalizedPath === '/account/users' || isUserDetailPath
                ? 'users'
                : isCrmPath(normalizedPath)
                  ? 'people'
                : isMarketingPath(normalizedPath)
                  ? 'seo'
                : isKnownTabPath
                  ? (normalizedPath.slice(1) as Tab)
                  : null;

    if (requestedTab && !canAccessPage(requestedTab)) {
      navigate(TAB_PATHS[firstAccessibleTab], { replace: true });
    }
  }, [
    authReady,
    currentUser,
    requiresPasswordChange,
    isLoginPath,
    isResetPasswordPath,
    normalizedPath,
    search,
    hash,
    navigate,
    firstAccessibleTab,
    canAccessPage,
  ]);
}

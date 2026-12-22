import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RuntimeFeatureMap } from '@/config/runtimeCapabilities';
import { useAppData } from '@/app/useAppData';

const {
  mockUseListings,
  mockUseShopifyProducts,
  mockUseHiFiShark,
  mockUseEbayListings,
  mockUseApprovalQueueSummary,
  mockUseCombinedListingsReadyForPublishingCount,
  mockUseShopifyApprovalQueueSummary,
  mockUseUsedGearWorkflowDashboardTargets,
  mockUseUsedGearWorkflowAnalyticsSnapshot,
  mockUseUsedGearWorkflowPostPublishSummary,
  mockUseJotFormInquiries,
  mockUseDashboardMetrics,
  mockGetRuntimeFeatureCapabilities,
} = vi.hoisted(() => ({
  mockUseListings: vi.fn(),
  mockUseShopifyProducts: vi.fn(),
  mockUseHiFiShark: vi.fn(),
  mockUseEbayListings: vi.fn(),
  mockUseApprovalQueueSummary: vi.fn(),
  mockUseCombinedListingsReadyForPublishingCount: vi.fn(),
  mockUseShopifyApprovalQueueSummary: vi.fn(),
  mockUseUsedGearWorkflowDashboardTargets: vi.fn(),
  mockUseUsedGearWorkflowAnalyticsSnapshot: vi.fn(),
  mockUseUsedGearWorkflowPostPublishSummary: vi.fn(),
  mockUseJotFormInquiries: vi.fn(),
  mockUseDashboardMetrics: vi.fn(),
  mockGetRuntimeFeatureCapabilities: vi.fn<() => RuntimeFeatureMap>(),
}));

vi.mock('@/config/runtimeEnv', () => ({
  requireEnv: vi.fn(() => 'Inventory'),
  requireOneOfEnv: vi.fn(() => 'Inventory'),
  checkOptionalEnv: vi.fn(() => ''),
  checkOptionalEnvOneOf: vi.fn(() => ''),
}));

vi.mock('@/config/runtimeCapabilities', () => ({
  getRuntimeFeatureCapabilities: mockGetRuntimeFeatureCapabilities,
}));

vi.mock('@/hooks/useListings', () => ({
  useListings: mockUseListings,
}));

vi.mock('@/hooks/useShopifyProducts', () => ({
  useShopifyProducts: mockUseShopifyProducts,
}));

vi.mock('@/hooks/useHiFiShark', () => ({
  useHiFiShark: mockUseHiFiShark,
}));

vi.mock('@/hooks/useEbayListings', () => ({
  useEbayListings: mockUseEbayListings,
}));

vi.mock('@/hooks/useApprovalQueueSummary', () => ({
  useApprovalQueueSummary: mockUseApprovalQueueSummary,
}));

vi.mock('@/hooks/useCombinedListingsReadyForPublishingCount', () => ({
  useCombinedListingsReadyForPublishingCount: mockUseCombinedListingsReadyForPublishingCount,
}));

vi.mock('@/hooks/useShopifyApprovalQueueSummary', () => ({
  useShopifyApprovalQueueSummary: mockUseShopifyApprovalQueueSummary,
}));

vi.mock('@/hooks/useUsedGearWorkflowDashboardTargets', () => ({
  useUsedGearWorkflowDashboardTargets: mockUseUsedGearWorkflowDashboardTargets,
}));

vi.mock('@/hooks/useUsedGearWorkflowAnalyticsSnapshot', () => ({
  useUsedGearWorkflowAnalyticsSnapshot: mockUseUsedGearWorkflowAnalyticsSnapshot,
}));

vi.mock('@/hooks/useUsedGearWorkflowPostPublishSummary', () => ({
  useUsedGearWorkflowPostPublishSummary: mockUseUsedGearWorkflowPostPublishSummary,
}));

vi.mock('@/hooks/useJotForm', () => ({
  useJotFormInquiries: mockUseJotFormInquiries,
}));

vi.mock('@/hooks/useDashboardMetrics', () => ({
  useDashboardMetrics: mockUseDashboardMetrics,
}));

vi.mock('@/services/equipmentAI', () => ({
  getAIProvider: vi.fn(() => ({ provider: 'none' })),
}));

const unavailableFeatures: RuntimeFeatureMap = {
  jotform: {
    available: false,
    message: 'Missing public runtime config: VITE_JOTFORM_FORM_ID.',
    missingEnvNames: ['VITE_JOTFORM_FORM_ID'],
  },
  ebay: {
    available: false,
    message: 'Missing public runtime config: VITE_EBAY_AUTH_HOST.',
    missingEnvNames: ['VITE_EBAY_AUTH_HOST'],
  },
  approvalEbay: {
    available: false,
    message: 'Missing public runtime config: VITE_AIRTABLE_APPROVAL_TABLE_REF.',
    missingEnvNames: ['VITE_AIRTABLE_APPROVAL_TABLE_REF'],
  },
  approvalShopify: {
    available: false,
    message: 'Missing public runtime config: VITE_AIRTABLE_SHOPIFY_APPROVAL_TABLE_REF.',
    missingEnvNames: ['VITE_AIRTABLE_SHOPIFY_APPROVAL_TABLE_REF'],
  },
  approvalCombined: {
    available: false,
    message: 'Missing public runtime config: VITE_AIRTABLE_COMBINED_LISTINGS_TABLE_REF.',
    missingEnvNames: ['VITE_AIRTABLE_COMBINED_LISTINGS_TABLE_REF'],
  },
};

describe('useAppData', () => {
  beforeEach(() => {
    mockGetRuntimeFeatureCapabilities.mockReset();
    mockGetRuntimeFeatureCapabilities.mockReturnValue(unavailableFeatures);
    mockUseListings.mockReset();
    mockUseListings.mockReturnValue({ listings: [], loading: false, error: null, refetch: vi.fn() });
    mockUseShopifyProducts.mockReset();
    mockUseShopifyProducts.mockReturnValue({ products: [], loading: false, error: null, refetch: vi.fn() });
    mockUseHiFiShark.mockReset();
    mockUseHiFiShark.mockReturnValue({ listings: [], loading: false, error: null, currentSlug: '', search: vi.fn() });
    mockUseEbayListings.mockReset();
    mockUseEbayListings.mockReturnValue({
      authenticated: false,
      restoringSession: false,
      loading: false,
      error: null,
      runtimeConfig: null,
      inventoryItems: [],
      offers: [],
      recentListings: [],
      total: 0,
      refetch: vi.fn(),
    });
    mockUseApprovalQueueSummary.mockReset();
    mockUseApprovalQueueSummary.mockReturnValue({ loading: false, error: null, total: 0, approved: 0, pending: 0, refetch: vi.fn() });
    mockUseCombinedListingsReadyForPublishingCount.mockReset();
    mockUseCombinedListingsReadyForPublishingCount.mockReturnValue({ loading: false, error: null, count: 0, refetch: vi.fn() });
    mockUseShopifyApprovalQueueSummary.mockReset();
    mockUseShopifyApprovalQueueSummary.mockReturnValue({ loading: false, error: null, total: 0, approved: 0, pending: 0, refetch: vi.fn() });
    mockUseUsedGearWorkflowDashboardTargets.mockReset();
    mockUseUsedGearWorkflowDashboardTargets.mockReturnValue({
      loading: false,
      error: null,
      pendingReviewOldestGroup: { id: null, label: null },
      progressOldestGroup: { id: null, label: null },
      refetch: vi.fn(),
    });
    mockUseUsedGearWorkflowAnalyticsSnapshot.mockReset();
    mockUseUsedGearWorkflowAnalyticsSnapshot.mockReturnValue({
      loading: false,
      error: null,
      totalCount: 0,
      pendingReviewCount: 0,
      trashCount: 0,
      progressCount: 0,
      postPublishCount: 0,
      statusCounts: {
        'Pending Review': 0,
        'Unqualified': 0,
        'Accepted - Awaiting Arrival': 0,
        'Accepted - Arrived, Awaiting SKU': 0,
        'Accepted - Arrived, Awaiting Missing Item': 0,
        'Testing In Progress': 0,
        'Photography In Progress': 0,
        'Awaiting Pre-Listing Review': 0,
        'Listed, Shopify': 0,
        'Listed, eBay': 0,
        'Stale Listing, Shopify': 0,
        'Stale Listing, eBay': 0,
        'Sold - Ready to Ship': 0,
        'Shipped': 0,
      },
      marketplace: {
        shopifyLiveCount: 0,
        shopifyStaleCount: 0,
        ebayLiveCount: 0,
        ebayStaleCount: 0,
        soldReadyCount: 0,
        shippedCount: 0,
      },
      ownership: {
        pendingReviewMineCount: 0,
        pendingReviewUnassignedCount: 0,
        progressMineCount: 0,
        progressUnassignedCount: 0,
      },
      age: {
        pendingReviewAlertCount: 0,
        oldestPendingReviewAgeDays: null,
        progressAlertCount: 0,
        oldestProgressAgeDays: null,
        activeNearStaleCount: 0,
        staleFollowUpCount: 0,
        oldestListedAgeDays: null,
        oldestStaleAgeDays: null,
      },
      refetch: vi.fn(),
    });
    mockUseUsedGearWorkflowPostPublishSummary.mockReset();
    mockUseUsedGearWorkflowPostPublishSummary.mockReturnValue({
      loading: false,
      error: null,
      activeListingCount: 0,
      staleListingCount: 0,
      staleListingMineCount: 0,
      staleListingUnassignedCount: 0,
      soldReadyCount: 0,
      soldReadyMineCount: 0,
      soldReadyUnassignedCount: 0,
      shippedCount: 0,
      totalCount: 0,
      refetch: vi.fn(),
    });
    mockUseJotFormInquiries.mockReset();
    mockUseJotFormInquiries.mockReturnValue({ submissions: [], loading: false, polling: false, error: null, refetch: vi.fn(), lastUpdated: null, freshCount: 0, clearFresh: vi.fn() });
    mockUseDashboardMetrics.mockReset();
    mockUseDashboardMetrics.mockReturnValue({
      thisWeekSubs: [],
      recentSubs: [],
      draftProducts: [],
      activeProducts: [],
      archivedProducts: [],
      submissionDays: [],
      topBrands: [],
      now: 0,
      insights: [],
      componentTypeSummary: [],
      airtableBrandSummary: [],
      airtableDistributorSummary: [],
      typeTable: [],
      acquisitionCost: 0,
      inventoryValue: 0,
      avgAskPrice: 0,
      sellThroughPct: null,
      grossMarginPct: null,
      submissionsTrend: { direction: 'flat', text: 'Flat' },
      dealsTrend: { direction: 'flat', text: 'Flat' },
      acquisitionTrend: { direction: 'flat', text: 'Flat' },
      inventoryTrend: { direction: 'flat', text: 'Flat' },
      salesTrend: { direction: 'flat', text: 'Flat' },
      marginTrend: { direction: 'flat', text: 'Flat' },
      maxDayCount: 0,
      airtableInventoryValue: 0,
      uniqueBrands: 0,
      uniqueTypes: 0,
      maxComponentTypeCount: 0,
      maxBrandCount: 0,
    });
  });

  it.each([
    { loading: true, error: null },
    { loading: false, error: 'Queue load failed' },
  ])('excludes unavailable Post-Publish counts from dashboard insights: %j', (state) => {
    mockUseUsedGearWorkflowPostPublishSummary.mockReturnValue({
      ...mockUseUsedGearWorkflowPostPublishSummary(),
      ...state,
      staleListingCount: 3,
    });
    renderHook(() => useAppData({
      activeTab: 'dashboard',
      canAccessPage: () => true,
      currentUserName: 'Taylor Reviewer',
      users: [{ role: 'admin' }],
    }));
    expect(mockUseDashboardMetrics).toHaveBeenLastCalledWith([], [], [], undefined);
  });

  it('disables optional feature fetches when runtime config is unavailable', () => {
    const { result } = renderHook(() => useAppData({
      activeTab: 'dashboard',
      canAccessPage: () => true,
      currentUserName: 'Taylor Reviewer',
      users: [{ role: 'admin' }],
    }));

    expect(mockUseEbayListings).toHaveBeenCalledWith(false);
    expect(mockUseApprovalQueueSummary).toHaveBeenCalledWith(false);
    expect(mockUseCombinedListingsReadyForPublishingCount).toHaveBeenCalledWith(false);
    expect(mockUseShopifyApprovalQueueSummary).toHaveBeenCalledWith(false);
    expect(mockUseUsedGearWorkflowDashboardTargets).toHaveBeenCalledWith(true);
    expect(mockUseUsedGearWorkflowAnalyticsSnapshot).toHaveBeenCalledWith(true, 'Taylor Reviewer');
    expect(mockUseUsedGearWorkflowPostPublishSummary).toHaveBeenCalledWith(true, 'Taylor Reviewer');
    expect(mockUseJotFormInquiries).toHaveBeenCalledWith('', 60_000, false);
    expect(result.current.runtimeFeatures).toEqual(unavailableFeatures);
  });

  it('disables all authenticated data sources while auth routes are active', () => {
    renderHook(() => useAppData({
      enabled: false,
      activeTab: 'dashboard',
      canAccessPage: () => true,
      currentUserName: '',
      users: [{ role: 'admin' }],
    }));

    expect(mockUseListings).toHaveBeenCalledWith('Inventory', '', false);
    expect(mockUseShopifyProducts).toHaveBeenCalledWith(false);
    expect(mockUseEbayListings).toHaveBeenCalledWith(false);
    expect(mockUseApprovalQueueSummary).toHaveBeenCalledWith(false);
    expect(mockUseCombinedListingsReadyForPublishingCount).toHaveBeenCalledWith(false);
    expect(mockUseShopifyApprovalQueueSummary).toHaveBeenCalledWith(false);
    expect(mockUseUsedGearWorkflowDashboardTargets).toHaveBeenCalledWith(false);
    expect(mockUseUsedGearWorkflowAnalyticsSnapshot).toHaveBeenCalledWith(false, '');
    expect(mockUseUsedGearWorkflowPostPublishSummary).toHaveBeenCalledWith(false, '');
    expect(mockUseJotFormInquiries).toHaveBeenCalledWith('', 60_000, false);
  });

  it('enables the combined listings ready count only when the combined approval feature is available', () => {
    mockGetRuntimeFeatureCapabilities.mockReturnValue({
      ...unavailableFeatures,
      approvalCombined: {
        available: true,
        message: null,
        missingEnvNames: [],
      },
    });

    renderHook(() => useAppData({
      enabled: true,
      activeTab: 'dashboard',
      canAccessPage: (page) => page === 'listings',
      currentUserName: 'Taylor Reviewer',
      users: [{ role: 'admin' }],
    }));

    expect(mockUseCombinedListingsReadyForPublishingCount).toHaveBeenCalledWith(true);
  });
});
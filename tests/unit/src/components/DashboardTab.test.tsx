import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DashboardTab } from '@/components/DashboardTab';
import type { DashboardTabViewModel } from '@/app/appTabViewModels';

vi.mock('@/components/dashboard/DashboardSectionNav', () => ({
  DashboardSectionNav: () => <div>Section nav</div>,
}));

vi.mock('@/components/dashboard/DashboardOverviewInsightsSection', () => ({
  DashboardOverviewSection: () => <div>Overview section</div>,
  DashboardInsightsSection: () => <div>Insights section</div>,
}));

vi.mock('@/components/dashboard/DashboardAirtableSection', () => ({
  DashboardAirtableSection: ({ errorMessage }: { errorMessage?: string | null }) => <div>Airtable section:{errorMessage ?? 'ok'}</div>,
}));

vi.mock('@/components/dashboard/DashboardEbaySection', () => ({
  DashboardEbaySection: () => <div>eBay section</div>,
}));

vi.mock('@/components/dashboard/DashboardShopifySection', () => ({
  DashboardShopifySection: () => <div>Shopify section</div>,
}));

vi.mock('@/components/dashboard/DashboardJotformSection', () => ({
  DashboardJotformSection: () => <div>JotForm section</div>,
}));

vi.mock('@/components/dashboard/DashboardWorkflowSections', () => ({
  DashboardWorkflowSection: () => <div>Workflow section</div>,
}));

vi.mock('@/components/dashboard/DashboardActionsSection', () => ({
  DashboardActionsSection: () => <div>Actions section</div>,
}));

vi.mock('@/components/dashboard/useDashboardSectionTracking', () => ({
  useDashboardSectionTracking: () => ({
    activeSectionId: 'overview',
    scrollToSection: vi.fn(),
  }),
}));

function buildViewModel(): DashboardTabViewModel {
  return {
    loading: {
      airtable: false,
      shopify: false,
      jotform: false,
      approval: false,
      ebay: false,
      market: false,
    },
    data: {
      nonEmptyListings: [],
      products: [],
      jfSubmissions: [],
      thisWeekSubs: [],
      recentSubs: [],
      draftProducts: [],
      activeProducts: [],
      archivedProducts: [],
      submissionDays: [],
      topBrands: [],
      now: Date.now(),
      insights: [],
      componentTypeSummary: [],
      airtableBrandSummary: [],
      airtableDistributorSummary: [],
      airtableTypeTable: [],
    },
    kpis: {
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
      uniqueAirtableBrands: 0,
      uniqueAirtableTypes: 0,
      maxComponentTypeCount: 0,
      maxAirtableBrandCount: 0,
    },
    workflow: {
      accessiblePages: ['dashboard', 'inventory', 'shopify'],
      approvalError: null,
      approvalTotal: 0,
      approvalApproved: 0,
      approvalPending: 0,
      shopifyApprovalLoading: false,
      shopifyApprovalError: null,
      shopifyApprovalTotal: 0,
      shopifyApprovalApproved: 0,
      shopifyApprovalPending: 0,
      workflowDashboardTargets: {
        loading: false,
        error: null,
        pendingReviewOldestGroup: { id: null, label: null },
        progressOldestGroup: { id: null, label: null },
        refetch: vi.fn(),
      },
      workflowAnalytics: {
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
          'Approved for Publish': 0,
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
        postSale: {
          exceptionCount: 0,
          unresolvedExceptionCount: 0,
          resolvedExceptionCount: 0,
          cancelledCount: 0,
          refundedCount: 0,
          returnedCount: 0,
          partialRefundCount: 0,
          returnReceivedCount: 0,
          refundExposure: 0,
          missingDispositionCount: 0,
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
        lifecycle: {
          averageDaysToSell: null,
          averageDaysToShip: null,
          soldReadyAwaitingShipmentCount: 0,
          oldestSoldReadyAgeDays: null,
        },
        refetch: vi.fn(),
      },
      workflowPostPublishLoading: false,
      workflowPostPublishError: null,
      workflowActiveListingCount: 0,
      workflowStaleListingCount: 0,
      workflowStaleListingMineCount: 0,
      workflowStaleListingUnassignedCount: 0,
      workflowSoldReadyCount: 0,
      workflowSoldReadyMineCount: 0,
      workflowSoldReadyUnassignedCount: 0,
      workflowShippedCount: 0,
      aiProvider: 'none',
      ebayAuthenticated: false,
      ebayRestoringSession: false,
      ebayError: null,
      ebayTotal: 0,
      ebayPublishedCount: 0,
      ebayDraftCount: 0,
      marketError: null,
      marketCurrentSlug: '',
      marketListingCount: 0,
      userCount: 0,
      adminCount: 0,
      currentUserRole: 'owner',
      currentUserName: 'Taylor Reviewer',
      canViewSensitiveMetrics: true,
    },
    status: {
      sources: [
        { key: 'airtable', label: 'Inventory', error: 'Inventory fetch failed', hasData: true },
        { key: 'shopify', label: 'Shopify', error: null, hasData: true },
      ],
    },
    actions: {
      onSelectTab: vi.fn(),
      onOpenInventoryWorkflowView: vi.fn(),
      onOpenInventoryPostPublishBucket: vi.fn(),
    },
  };
}

describe('DashboardTab', () => {
  it('exposes expanded sections for full-access roles', () => {
    render(<DashboardTab viewModel={buildViewModel()} />);

    // Signal Path: the home page header is a time-of-day greeting.
    expect(screen.getByRole('heading', { name: /^Good (morning|afternoon|evening)/ })).toBeInTheDocument();
    expect(screen.queryByText('Partial dashboard data')).not.toBeInTheDocument();
    expect(screen.getByText('Section nav')).toBeInTheDocument();
    expect(screen.getByText('Overview section')).toBeInTheDocument();
    expect(screen.getAllByText('Actions section')).toHaveLength(1);
    expect(screen.queryByText('Airtable section:Inventory fetch failed')).not.toBeInTheDocument();
    expect(screen.queryByText('Shopify section')).not.toBeInTheDocument();
  });

  it('shows the partial-data notice for developer roles', () => {
    const viewModel = buildViewModel();
    viewModel.workflow.currentUserRole = 'developer';

    render(<DashboardTab viewModel={viewModel} />);

    expect(screen.getByText('Partial dashboard data')).toBeInTheDocument();
  });

  it('keeps limited-role dashboards focused on the overview section', () => {
    const viewModel = buildViewModel();
    viewModel.workflow.currentUserRole = 'tester';
    viewModel.workflow.canViewSensitiveMetrics = false;
    viewModel.workflow.accessiblePages = ['dashboard', 'testing-queue', 'testing'];

    render(<DashboardTab viewModel={viewModel} />);

    expect(screen.getByText('Overview section')).toBeInTheDocument();
    expect(screen.queryByText('Airtable section:Inventory fetch failed')).not.toBeInTheDocument();
    expect(screen.queryByText('JotForm section')).not.toBeInTheDocument();
    expect(screen.queryByText('Shopify section')).not.toBeInTheDocument();
  });
});
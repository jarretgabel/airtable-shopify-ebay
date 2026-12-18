import { LoadingSurface } from '@/components/app/StateSurfaces';
import { useEffect, useMemo, useState } from 'react';
import { AppPageLayout } from '@/components/app/AppPageLayout';
import { AppPageStatSection } from '@/components/app/AppPageStatSection';
import { AppPageSectionSurface } from '@/components/app/AppPageSectionSurface';
import { AppSectionTitle } from '@/components/app/AppSectionTitle';
import { MainPageSectionNav } from '@/components/app/MainPageSectionNav';
import { PENDING_LISTINGS_SECTION_KEY, useListingChannels } from '@/components/app/ListingChannelContext';
import { QueueSearchToolbar } from '@/components/app/QueueSearchToolbar';
import { FeatureSearchBar } from '@/components/app/FeatureSearchBar';
import { useFeatureSearchRecords, type FeatureSearchCriteria } from '@/hooks/useFeatureSearchRecords';
import { FEATURE_SEARCH_FIELDS, type IncludedItemKey } from '@shared/includedItems';
import { usePageSectionTracking } from '@/components/app/usePageSectionTracking';
import { WorkflowPageHeader } from '@/components/app/WorkflowPageHeader';
import { AccentActionButton } from '@/components/app/AccentActionButton';
import { ApprovalQueueTable } from '@/components/approval/ApprovalQueueTable';
import {
  filterCombinedNeedsFurtherWorkRecords,
  filterCombinedReadyForPublishingRecords,
  getRecordFieldText,
  normalizeCombinedWorkflowStatus,
} from '@/components/approval/combinedListingsReadyForPublishing';
import { errorSurfaceClass } from '@/components/tabs/uiClasses';
import { isReadyForRequiredFields } from '@/components/approval/requiredFieldStatus';
import { trackWorkflowEvent } from '@/services/workflowAnalytics';
import {
  getCombinedListingsReadinessSummary,
  getRecordsFromResolvedSource,
  updateRecordFromResolvedSource,
  type CombinedListingsReadinessSummary,
} from '@/services/app-api/airtable';
import { displayValue, useApprovalStore } from '@/stores/approvalStore';
import { AirtableRecord } from '@/types/airtable';

type QueueQuickFilter = 'all' | 'pending' | 'ready' | 'needs-fields' | 'approved';
type QueueExtraFilter = 'all' | 'shopify-active' | 'shopify-draft' | 'shopify-archived' | 'ebay-live' | 'ebay-draft-offer' | 'ebay-approved-to-publish' | 'ebay-stale' | 'workflow-pre-listing-review' | 'workflow-approved-for-publish';
type CombinedQueueSectionKey = 'ready-for-publishing' | 'needs-further-work';
type CombinedQueueSortMode =
  | 'default'
  | 'title-asc'
  | 'title-desc'
  | 'vendor-asc'
  | 'vendor-desc'
  | 'price-desc'
  | 'price-asc'
  | 'sku-asc'
  | 'sku-desc'
  | 'shopify-ready-asc'
  | 'shopify-ready-desc'
  | 'ebay-ready-asc'
  | 'ebay-ready-desc'
  | 'workflow-status-asc'
  | 'workflow-status-desc';

interface QueueExtraFilterDefinition {
  id: Exclude<QueueExtraFilter, 'all'>;
  label: string;
  matches: (record: AirtableRecord) => boolean;
}

const queueFilterButtonClass = 'rounded-lg border px-3.5 py-2 text-[0.82rem] font-semibold transition';
const FILTER_STORAGE_PREFIX = 'approval-queue-filter';
const approvalQueueSurfaceClass = '';
const COMBINED_QUEUE_INITIAL_FETCH_LIMIT = 40;
const COMBINED_QUEUE_FETCH_STEP = 80;
const COMBINED_QUEUE_MAX_FETCH_LIMIT = 1000;
const COMBINED_WORK_SERVER_SEARCH_FIELDS = [
  'SKU',
  'Item Title',
  'Vendor',
  'Model',
  'Workflow Status',
  'Make',
];
const COMBINED_QUEUE_SECTION_IDS: Record<CombinedQueueSectionKey, string> = {
  'ready-for-publishing': 'combined-listings-ready-for-publishing',
  'needs-further-work': 'combined-listings-needs-further-work',
};
const COMBINED_APPROVED_WORKFLOW_STATUSES = ['Awaiting Pre-Listing Review', 'Approved for Publish', 'Listed, Shopify', 'Listed, eBay'];

function isApprovedRecord(record: AirtableRecord, approvedFieldName: string): boolean {
  const raw = record.fields[approvedFieldName];
  return raw === true || String(raw ?? '').toLowerCase() === 'true' || String(raw ?? '').toLowerCase() === 'yes';
}

function buildSearchableRecordText(
  record: AirtableRecord,
  fieldNames: string[],
): string {
  return fieldNames
    .filter((fieldName) => fieldName.trim().length > 0)
    .map((fieldName) => displayValue(record.fields[fieldName]))
    .join(' ')
    .toLowerCase();
}

function readStoredFilter<T extends string>(storageKey: string, fallback: T, allowedValues: readonly T[]): T {
  if (typeof window === 'undefined') return fallback;

  const raw = window.localStorage.getItem(storageKey);
  return raw && allowedValues.includes(raw as T) ? (raw as T) : fallback;
}

function writeStoredFilter(storageKey: string, value: string): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(storageKey, value);
}

function normalizeShopifyStatus(record: AirtableRecord, formatFieldName: string): string {
  return getRecordFieldText(record, [formatFieldName]).trim().toLowerCase();
}

function normalizeEbayWorkflowStatus(record: AirtableRecord): string {
  return getRecordFieldText(record, ['Workflow Status']).trim().toLowerCase();
}

function normalizeEbayOfferStatus(record: AirtableRecord): string {
  return getRecordFieldText(record, ['eBay Offer Status']).trim().toLowerCase();
}

function parseSortableNumber(value: unknown): number | null {
  const raw = displayValue(value).replace(/[^0-9.-]+/g, '');
  if (!raw) return null;

  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

function sortCombinedRecords(
  records: AirtableRecord[],
  sortMode: CombinedQueueSortMode,
  titleFieldName: string,
  vendorFieldName: string,
  priceFieldName: string,
  skuFieldName: string,
  shopifyRequiredFieldNames: string[],
  ebayRequiredFieldNames: string[],
): AirtableRecord[] {
  if (sortMode === 'default') return records;

  const sortedRecords = [...records];
  sortedRecords.sort((left, right) => {
    if (sortMode === 'title-asc' || sortMode === 'title-desc') {
      const comparison = getRecordFieldText(left, [titleFieldName]).localeCompare(getRecordFieldText(right, [titleFieldName]), undefined, { sensitivity: 'base' });
      return sortMode === 'title-desc' ? -comparison : comparison;
    }

    if (sortMode === 'vendor-asc' || sortMode === 'vendor-desc') {
      const comparison = getRecordFieldText(left, [vendorFieldName]).localeCompare(getRecordFieldText(right, [vendorFieldName]), undefined, { sensitivity: 'base' });
      return sortMode === 'vendor-desc' ? -comparison : comparison;
    }

    if (sortMode === 'sku-asc' || sortMode === 'sku-desc') {
      const leftSku = getRecordFieldText(left, [skuFieldName, 'SKU']);
      const rightSku = getRecordFieldText(right, [skuFieldName, 'SKU']);
      const comparison = leftSku.localeCompare(rightSku, undefined, { sensitivity: 'base', numeric: true });
      return sortMode === 'sku-desc' ? -comparison : comparison;
    }

    if (sortMode === 'workflow-status-asc' || sortMode === 'workflow-status-desc') {
      const leftStatus = normalizeCombinedWorkflowStatus(left);
      const rightStatus = normalizeCombinedWorkflowStatus(right);
      const comparison = leftStatus.localeCompare(rightStatus, undefined, { sensitivity: 'base' });
      return sortMode === 'workflow-status-desc' ? -comparison : comparison;
    }

    if (sortMode === 'shopify-ready-asc' || sortMode === 'shopify-ready-desc') {
      const leftValue = isReadyForRequiredFields(left.fields, shopifyRequiredFieldNames) ? 'Ready' : 'Needs Fields';
      const rightValue = isReadyForRequiredFields(right.fields, shopifyRequiredFieldNames) ? 'Ready' : 'Needs Fields';
      const comparison = leftValue.localeCompare(rightValue, undefined, { sensitivity: 'base' });
      return sortMode === 'shopify-ready-desc' ? -comparison : comparison;
    }

    if (sortMode === 'ebay-ready-asc' || sortMode === 'ebay-ready-desc') {
      const leftValue = isReadyForRequiredFields(left.fields, ebayRequiredFieldNames) ? 'Ready' : 'Needs Fields';
      const rightValue = isReadyForRequiredFields(right.fields, ebayRequiredFieldNames) ? 'Ready' : 'Needs Fields';
      const comparison = leftValue.localeCompare(rightValue, undefined, { sensitivity: 'base' });
      return sortMode === 'ebay-ready-desc' ? -comparison : comparison;
    }

    const leftPrice = parseSortableNumber(left.fields[priceFieldName]);
    const rightPrice = parseSortableNumber(right.fields[priceFieldName]);
    if (leftPrice === null && rightPrice === null) return 0;
    if (leftPrice === null) return 1;
    if (rightPrice === null) return -1;

    return sortMode === 'price-desc' ? rightPrice - leftPrice : leftPrice - rightPrice;
  });

  return sortedRecords;
}

function buildExtraFilterDefinitions(
  approvalChannel: 'shopify' | 'ebay' | 'combined',
  records: AirtableRecord[],
  formatFieldName: string,
): QueueExtraFilterDefinition[] {
  if (approvalChannel === 'shopify') {
    const definitions: QueueExtraFilterDefinition[] = [
      {
        id: 'shopify-active',
        label: 'Active',
        matches: (record) => normalizeShopifyStatus(record, formatFieldName) === 'active',
      },
      {
        id: 'shopify-draft',
        label: 'Draft',
        matches: (record) => normalizeShopifyStatus(record, formatFieldName) === 'draft',
      },
      {
        id: 'shopify-archived',
        label: 'Archived',
        matches: (record) => normalizeShopifyStatus(record, formatFieldName) === 'archived',
      },
    ];

    return definitions.filter((definition) => records.some((record) => definition.matches(record)));
  }

  if (approvalChannel === 'ebay') {
    const definitions: QueueExtraFilterDefinition[] = [
      {
        id: 'ebay-live',
        label: 'Live Offer',
        matches: (record) => {
          const offerStatus = normalizeEbayOfferStatus(record);
          const workflowStatus = normalizeEbayWorkflowStatus(record);
          return offerStatus === 'active' || offerStatus === 'published' || offerStatus === 'live' || workflowStatus === 'listed, ebay';
        },
      },
      {
        id: 'ebay-draft-offer',
        label: 'Draft Offer',
        matches: (record) => normalizeEbayOfferStatus(record) === 'draft',
      },
      {
        id: 'ebay-approved-to-publish',
        label: 'Approved to Publish',
        matches: (record) => normalizeEbayWorkflowStatus(record) === 'approved for publish',
      },
      {
        id: 'ebay-stale',
        label: 'Stale',
        matches: (record) => normalizeEbayWorkflowStatus(record) === 'stale listing, ebay',
      },
    ];

    return definitions.filter((definition) => records.some((record) => definition.matches(record)));
  }

  if (approvalChannel === 'combined') {
    const definitions: QueueExtraFilterDefinition[] = [
      {
        id: 'workflow-pre-listing-review',
        label: 'Needs Review',
        matches: (record) => normalizeEbayWorkflowStatus(record) === 'awaiting pre-listing review',
      },
      {
        id: 'workflow-approved-for-publish',
        label: 'Approved to Publish',
        matches: (record) => normalizeEbayWorkflowStatus(record) === 'approved for publish',
      },
    ];

    return definitions.filter((definition) => records.some((record) => definition.matches(record)));
  }

  return [];
}

function matchesQuickFilter(
  record: AirtableRecord,
  approvedFieldName: string,
  requiredFieldNames: string[],
  filter: QueueQuickFilter,
): boolean {
  const approved = isApprovedRecord(record, approvedFieldName);
  const missingRequiredFields = !isReadyForRequiredFields(record.fields, requiredFieldNames);

  switch (filter) {
    case 'approved':
      return approved;
    case 'needs-fields':
      return missingRequiredFields;
    case 'ready':
      return !approved && !missingRequiredFields;
    case 'pending':
      return !approved;
    default:
      return true;
  }
}

function quickFilterLabel(filter: QueueQuickFilter): string {
  switch (filter) {
    case 'pending':
      return 'Pending';
    case 'ready':
      return 'Ready';
    case 'needs-fields':
      return 'Needs Fields';
    case 'approved':
      return 'Approved';
    default:
      return 'All';
  }
}

function defaultQuickFilterForChannel(channel: 'shopify' | 'ebay' | 'combined'): QueueQuickFilter {
  if (channel === 'shopify') return 'pending';
  if (channel === 'ebay') return 'ready';
  return 'all';
}

interface ListingApprovalQueuePanelProps {
  hasTableReference: boolean;
  error: string | null;
  loading: boolean;
  approvalChannel: 'shopify' | 'ebay' | 'combined';
  creatingShopifyListing: boolean;
  saving: boolean;
  tableReference: string;
  tableName?: string;
  records: AirtableRecord[];
  approvedFieldName: string;
  shopifyRequiredFieldNames: string[];
  ebayRequiredFieldNames: string[];
  combinedRequiredFieldNames: string[];
  titleFieldName: string;
  formatFieldName: string;
  priceFieldName: string;
  vendorFieldName: string;
  qtyFieldName: string;
  openRecord: (record: AirtableRecord) => void;
  onSelectRecord: (recordId: string) => void;
  createNewShopifyListing: () => Promise<void>;
  loadRecords: (
    tableReference: string,
    tableName?: string,
    force?: boolean,
    options?: {
      combinedMaxRecords?: number;
    },
  ) => Promise<void>;
}

export function ListingApprovalQueuePanel({
  hasTableReference,
  error,
  loading,
  approvalChannel,
  creatingShopifyListing,
  saving,
  tableReference,
  tableName,
  records,
  approvedFieldName,
  shopifyRequiredFieldNames,
  ebayRequiredFieldNames,
  combinedRequiredFieldNames,
  titleFieldName,
  formatFieldName,
  priceFieldName,
  vendorFieldName,
  qtyFieldName,
  openRecord,
  onSelectRecord,
  createNewShopifyListing,
  loadRecords,
}: ListingApprovalQueuePanelProps) {
  const isCombinedApproval = approvalChannel === 'combined';
  const listingChannels = useListingChannels();
  const combinedSectionItems = useMemo(
    () => isCombinedApproval
      ? [
        { id: COMBINED_QUEUE_SECTION_IDS['ready-for-publishing'], key: 'ready-for-publishing' as const, label: 'Ready for Publishing' },
        { id: COMBINED_QUEUE_SECTION_IDS['needs-further-work'], key: 'needs-further-work' as const, label: 'Needs Further Work' },
      ]
      : [{ id: 'listing-approval-queue', key: 'needs-further-work' as const, label: 'Listing Queue' }],
    [isCombinedApproval],
  );
  const { activeSectionId, scrollToSection } = usePageSectionTracking(combinedSectionItems, combinedSectionItems[0]?.id ?? 'listing-approval-queue');
  const activeCombinedSectionKey = useMemo<CombinedQueueSectionKey>(
    () => combinedSectionItems.find((item) => item.id === activeSectionId)?.key ?? 'ready-for-publishing',
    [activeSectionId, combinedSectionItems],
  );
  useEffect(() => {
    const pending = sessionStorage.getItem(PENDING_LISTINGS_SECTION_KEY);
    if (!pending || !isCombinedApproval) return;
    const sectionId = combinedSectionItems.find((item) => item.key === pending)?.id;
    if (sectionId && document.getElementById(sectionId)) {
      sessionStorage.removeItem(PENDING_LISTINGS_SECTION_KEY);
      requestAnimationFrame(() => scrollToSection(sectionId));
    }
  }, [combinedSectionItems, isCombinedApproval, loading, records.length, scrollToSection]);
  const supportsQuickFilters = approvalChannel !== 'combined';
  const quickFilterStorageKey = `${FILTER_STORAGE_PREFIX}:${approvalChannel}:quick`;
  const extraFilterStorageKey = `${FILTER_STORAGE_PREFIX}:${approvalChannel}:extra`;
  const [searchQuery, setSearchQuery] = useState('');
  const [combinedReadySearchQuery, setCombinedReadySearchQuery] = useState('');
  const [combinedWorkSearchQuery, setCombinedWorkSearchQuery] = useState('');
  const [combinedReadySortMode, setCombinedReadySortMode] = useState<CombinedQueueSortMode>('default');
  const [combinedWorkSortMode, setCombinedWorkSortMode] = useState<CombinedQueueSortMode>('default');
  const [combinedWorkWorkflowFilter, setCombinedWorkWorkflowFilter] = useState('all');
  const [combinedFetchLimit, setCombinedFetchLimit] = useState(COMBINED_QUEUE_INITIAL_FETCH_LIMIT);
  const [combinedLoadingMore, setCombinedLoadingMore] = useState(false);
  const [combinedExhausted, setCombinedExhausted] = useState(false);
  const [readinessRefreshKey, setReadinessRefreshKey] = useState(0);
  const [readinessSummary, setReadinessSummary] = useState<CombinedListingsReadinessSummary | null>(null);
  const [combinedWorkServerSearchRecords, setCombinedWorkServerSearchRecords] = useState<AirtableRecord[] | null>(null);
  const [combinedWorkServerSearchLoading, setCombinedWorkServerSearchLoading] = useState(false);
  const [combinedWorkServerSearchError, setCombinedWorkServerSearchError] = useState<string | null>(null);
  const [activeQuickFilter, setActiveQuickFilter] = useState<QueueQuickFilter>(() => readStoredFilter(quickFilterStorageKey, defaultQuickFilterForChannel(approvalChannel), ['all', 'pending', 'ready', 'needs-fields', 'approved'] as const));
  const [activeExtraFilter, setActiveExtraFilter] = useState<QueueExtraFilter>(() => readStoredFilter(extraFilterStorageKey, 'all', ['all', 'shopify-active', 'shopify-draft', 'shopify-archived', 'ebay-live', 'ebay-draft-offer', 'ebay-approved-to-publish', 'ebay-stale', 'workflow-pre-listing-review', 'workflow-approved-for-publish'] as const));
  const requiredFieldNames = approvalChannel === 'shopify'
    ? shopifyRequiredFieldNames
    : approvalChannel === 'ebay'
      ? ebayRequiredFieldNames
      : combinedRequiredFieldNames;
  const extraFilterDefinitions = useMemo(
    () => buildExtraFilterDefinitions(approvalChannel, records, formatFieldName),
    [approvalChannel, formatFieldName, records],
  );
  const [featureKeywords, setFeatureKeywords] = useState('');
  const [featureIncludes, setFeatureIncludes] = useState<IncludedItemKey[]>([]);
  const loadFeatureMatches = (criteria: FeatureSearchCriteria) => getRecordsFromResolvedSource(tableReference, tableName, {
    subset: 'listings-page',
    maxRecords: COMBINED_QUEUE_MAX_FETCH_LIMIT,
    ...(criteria.keywords ? { searchQuery: criteria.keywords, searchFields: [...FEATURE_SEARCH_FIELDS] } : {}),
    ...(criteria.includes.length > 0 ? { includes: criteria.includes } : {}),
  });
  const featureSearch = useFeatureSearchRecords({ keywords: featureKeywords, includes: featureIncludes }, loadFeatureMatches);
  const isFeatureSearchActive = isCombinedApproval && featureSearch.active;
  const featureMatchIds = useMemo(
    () => (isFeatureSearchActive ? new Set((featureSearch.records ?? []).map((record) => record.id)) : null),
    [featureSearch.records, isFeatureSearchActive],
  );
  // A feature search reads every listing on the server, so it replaces the paged rows while it is active.
  const baseRecords = useMemo(
    () => (isFeatureSearchActive ? featureSearch.records ?? [] : records),
    [featureSearch.records, isFeatureSearchActive, records],
  );
  const combinedWorkSearchQueryTrimmed = combinedWorkSearchQuery.trim();
  const isCombinedWorkServerSearchEnabled = isCombinedApproval && combinedWorkSearchQueryTrimmed.length > 0;

  useEffect(() => {
    if (!isCombinedWorkServerSearchEnabled) {
      setCombinedWorkServerSearchRecords(null);
      setCombinedWorkServerSearchError(null);
      setCombinedWorkServerSearchLoading(false);
      return;
    }

    let cancelled = false;
    setCombinedWorkServerSearchLoading(true);
    setCombinedWorkServerSearchError(null);

    void getRecordsFromResolvedSource(tableReference, tableName, {
      subset: 'listings-page',
      maxRecords: COMBINED_QUEUE_MAX_FETCH_LIMIT,
      searchQuery: combinedWorkSearchQueryTrimmed,
      searchFields: COMBINED_WORK_SERVER_SEARCH_FIELDS,
    })
      .then((nextRecords) => {
        if (cancelled) {
          return;
        }
        setCombinedWorkServerSearchRecords(nextRecords);
      })
      .catch((error) => {
        if (cancelled) {
          return;
        }
        setCombinedWorkServerSearchError(error instanceof Error ? error.message : 'Unable to search combined listings.');
        setCombinedWorkServerSearchRecords([]);
      })
      .finally(() => {
        if (!cancelled) {
          setCombinedWorkServerSearchLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [combinedWorkSearchQueryTrimmed, isCombinedWorkServerSearchEnabled, tableName, tableReference]);

  useEffect(() => {
    if (!supportsQuickFilters) return;
    writeStoredFilter(quickFilterStorageKey, activeQuickFilter);
  }, [activeQuickFilter, quickFilterStorageKey, supportsQuickFilters]);

  useEffect(() => {
    if (extraFilterDefinitions.length === 0) return;
    const allowedExtraFilters = new Set<QueueExtraFilter>(['all', ...extraFilterDefinitions.map((definition) => definition.id)]);
    if (!allowedExtraFilters.has(activeExtraFilter)) {
      setActiveExtraFilter('all');
      return;
    }

    writeStoredFilter(extraFilterStorageKey, activeExtraFilter);
  }, [activeExtraFilter, extraFilterDefinitions, extraFilterStorageKey]);

  const filteredRecords = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();
    const searchableFieldNames = [
      titleFieldName,
      vendorFieldName,
      formatFieldName,
      priceFieldName,
      qtyFieldName,
      'Workflow Status',
      'SKU',
      'Model',
      'Brand',
    ];

    return baseRecords.filter((record) => {
      if (supportsQuickFilters) {
        const passesQuickFilter = matchesQuickFilter(record, approvedFieldName, requiredFieldNames, activeQuickFilter);
        if (!passesQuickFilter) return false;
      }

      const passesExtraFilter = isCombinedApproval
        ? true
        : activeExtraFilter === 'all'
        || extraFilterDefinitions.find((definition) => definition.id === activeExtraFilter)?.matches(record)
        || false;
      if (!passesExtraFilter) return false;
      if (!normalizedQuery) return true;

      return buildSearchableRecordText(record, searchableFieldNames).includes(normalizedQuery);
    });
  }, [
    activeExtraFilter,
    activeQuickFilter,
    approvedFieldName,
    extraFilterDefinitions,
    formatFieldName,
    priceFieldName,
    qtyFieldName,
    baseRecords,
    requiredFieldNames,
    searchQuery,
    isCombinedApproval,
    supportsQuickFilters,
    titleFieldName,
    vendorFieldName,
  ]);

  const combinedReadyForPublishingRecords = useMemo(
    () => isCombinedApproval
      ? filterCombinedReadyForPublishingRecords(filteredRecords, {
          combinedRequiredFieldNames,
          shopifyRequiredFieldNames,
          ebayRequiredFieldNames,
        })
      : [],
    [
      combinedRequiredFieldNames,
      ebayRequiredFieldNames,
      filteredRecords,
      isCombinedApproval,
      shopifyRequiredFieldNames,
    ],
  );
  const combinedNeedsFurtherWorkSourceRecords = useMemo(() => {
    if (!isCombinedApproval) {
      return [] as AirtableRecord[];
    }

    if (isCombinedWorkServerSearchEnabled) {
      const searched = combinedWorkServerSearchRecords ?? [];
      return featureMatchIds ? searched.filter((record) => featureMatchIds.has(record.id)) : searched;
    }

    return filteredRecords;
  }, [combinedWorkServerSearchRecords, featureMatchIds, filteredRecords, isCombinedApproval, isCombinedWorkServerSearchEnabled]);
  const combinedNeedsFurtherWorkRecords = useMemo(
    () => isCombinedApproval
      ? filterCombinedNeedsFurtherWorkRecords(combinedNeedsFurtherWorkSourceRecords, {
          combinedRequiredFieldNames,
          shopifyRequiredFieldNames,
          ebayRequiredFieldNames,
        })
      : [],
    [
      combinedNeedsFurtherWorkSourceRecords,
      combinedRequiredFieldNames,
      ebayRequiredFieldNames,
      isCombinedApproval,
      shopifyRequiredFieldNames,
    ],
  );
  const combinedWorkWorkflowOptions = [
    { value: 'all', label: 'All Rows' },
    { value: 'shopify-ready', label: 'Ready for Shopify' },
    { value: 'ebay-ready', label: 'Ready for eBay' },
    { value: 'neither-ready', label: 'Not Ready for Either' },
  ];
  const filteredCombinedReadyForPublishingRecords = useMemo(() => {
    if (!isCombinedApproval) return [];
    const normalizedQuery = combinedReadySearchQuery.trim().toLowerCase();
    const readyRecords = combinedReadyForPublishingRecords.filter((record) => {
      if (!normalizedQuery) return true;

      return buildSearchableRecordText(record, [
        titleFieldName,
        vendorFieldName,
        priceFieldName,
        qtyFieldName,
        'Workflow Status',
        'SKU',
        'Model',
        'Brand',
      ]).includes(normalizedQuery);
    });

    return sortCombinedRecords(
      readyRecords,
      combinedReadySortMode,
      titleFieldName,
      vendorFieldName,
      priceFieldName,
      'SKU',
      shopifyRequiredFieldNames,
      ebayRequiredFieldNames,
    );
  }, [
    combinedReadyForPublishingRecords,
    combinedReadySearchQuery,
    combinedReadySortMode,
    isCombinedApproval,
    priceFieldName,
    qtyFieldName,
    titleFieldName,
    vendorFieldName,
  ]);
  const filteredCombinedNeedsFurtherWorkRecords = useMemo(() => {
    if (!isCombinedApproval) return [];
    const normalizedQuery = combinedWorkSearchQueryTrimmed.toLowerCase();
    const workRecords = combinedNeedsFurtherWorkRecords.filter((record) => {
      const shopifyReady = isReadyForRequiredFields(record.fields, shopifyRequiredFieldNames);
      const ebayReady = isReadyForRequiredFields(record.fields, ebayRequiredFieldNames);
      if (combinedWorkWorkflowFilter === 'shopify-ready' && !shopifyReady) return false;
      if (combinedWorkWorkflowFilter === 'ebay-ready' && !ebayReady) return false;
      if (combinedWorkWorkflowFilter === 'neither-ready' && (shopifyReady || ebayReady)) return false;
      if (!normalizedQuery) return true;

      return buildSearchableRecordText(record, [
        titleFieldName,
        vendorFieldName,
        priceFieldName,
        qtyFieldName,
        'Workflow Status',
        'SKU',
        'Model',
        'Brand',
      ]).includes(normalizedQuery);
    });

    return sortCombinedRecords(
      workRecords,
      combinedWorkSortMode,
      titleFieldName,
      vendorFieldName,
      priceFieldName,
      'SKU',
      shopifyRequiredFieldNames,
      ebayRequiredFieldNames,
    );
  }, [
    combinedNeedsFurtherWorkRecords,
    combinedWorkSearchQueryTrimmed,
    combinedWorkSortMode,
    combinedWorkWorkflowFilter,
    ebayRequiredFieldNames,
    isCombinedApproval,
    priceFieldName,
    qtyFieldName,
    shopifyRequiredFieldNames,
    titleFieldName,
    vendorFieldName,
  ]);
  const quickFilterCounts = useMemo(() => {
    if (!supportsQuickFilters) return null;

    return {
      all: records.length,
      pending: records.filter((record) => matchesQuickFilter(record, approvedFieldName, requiredFieldNames, 'pending')).length,
      ready: records.filter((record) => matchesQuickFilter(record, approvedFieldName, requiredFieldNames, 'ready')).length,
      'needs-fields': records.filter((record) => matchesQuickFilter(record, approvedFieldName, requiredFieldNames, 'needs-fields')).length,
      approved: records.filter((record) => matchesQuickFilter(record, approvedFieldName, requiredFieldNames, 'approved')).length,
    } satisfies Record<QueueQuickFilter, number>;
  }, [approvedFieldName, records, requiredFieldNames, supportsQuickFilters]);
  const extraFilterCounts = useMemo(() => {
    if (extraFilterDefinitions.length === 0) return null;

    return Object.fromEntries(
      extraFilterDefinitions.map((definition) => [definition.id, records.filter((record) => definition.matches(record)).length]),
    ) as Record<Exclude<QueueExtraFilter, 'all'>, number>;
  }, [extraFilterDefinitions, records]);

  const isFiltered = supportsQuickFilters
    ? filteredRecords.length !== records.length
    : searchQuery.trim().length > 0;
  const summaryStats = useMemo(() => {
    return [
      { label: 'Loaded Rows', value: records.length },
      { label: 'Pending', value: quickFilterCounts?.pending ?? 0 },
      { label: 'Ready', value: quickFilterCounts?.ready ?? 0 },
      { label: 'Approved', value: quickFilterCounts?.approved ?? 0 },
    ];
  }, [quickFilterCounts, records.length]);

  // The server counts every listing row, so "more rows exist" is exact when the summary is available.
  const combinedHasMoreRecords = isCombinedApproval
    && !isCombinedWorkServerSearchEnabled
    && !isFeatureSearchActive
    && !combinedExhausted
    && combinedFetchLimit < COMBINED_QUEUE_MAX_FETCH_LIMIT
    && (readinessSummary
      ? records.length < Math.min(readinessSummary.total, COMBINED_QUEUE_MAX_FETCH_LIMIT)
      : records.length >= combinedFetchLimit);
  const combinedReadyTotal = readinessSummary && combinedHasMoreRecords && combinedReadySearchQuery.trim() === ''
    ? readinessSummary.ready
    : undefined;
  const combinedWorkTotal = readinessSummary && combinedHasMoreRecords && combinedWorkWorkflowFilter === 'all'
    ? readinessSummary.needsWork
    : undefined;

  useEffect(() => {
    if (!isCombinedApproval) return;
    let cancelled = false;
    getCombinedListingsReadinessSummary()
      .then((summary) => { if (!cancelled) setReadinessSummary(summary); })
      .catch(() => { if (!cancelled) setReadinessSummary(null); });
    return () => { cancelled = true; };
  }, [isCombinedApproval, readinessRefreshKey]);

  const refreshQueue = () => {
    setCombinedExhausted(false);
    setReadinessRefreshKey((key) => key + 1);
    trackWorkflowEvent('approval_queue_refreshed', {
      tableReference,
    });
    void loadRecords(
      tableReference,
      tableName ?? '',
      true,
      isCombinedApproval ? { combinedMaxRecords: combinedFetchLimit } : undefined,
    );
  };

  const requestMoreCombinedRecords = async (nextPage: number, pageSize: number): Promise<boolean> => {
    if (!isCombinedApproval || combinedLoadingMore) {
      return false;
    }

    const minimumRequiredCount = nextPage * pageSize;
    if (!readinessSummary && records.length >= minimumRequiredCount) {
      return true;
    }

    const nextLimit = readinessSummary
      ? Math.min(COMBINED_QUEUE_MAX_FETCH_LIMIT, Math.max(readinessSummary.total, minimumRequiredCount))
      : Math.min(
        COMBINED_QUEUE_MAX_FETCH_LIMIT,
        Math.max(combinedFetchLimit + COMBINED_QUEUE_FETCH_STEP, minimumRequiredCount),
      );

    if (nextLimit <= combinedFetchLimit) {
      return false;
    }

    setCombinedLoadingMore(true);
    try {
      const previousCount = useApprovalStore.getState().records.length;
      await loadRecords(tableReference, tableName ?? '', true, { combinedMaxRecords: nextLimit });
      setCombinedFetchLimit(nextLimit);
      const loadedCount = useApprovalStore.getState().records.length;
      if (loadedCount <= previousCount) setCombinedExhausted(true);
      return loadedCount >= minimumRequiredCount;
    } finally {
      setCombinedLoadingMore(false);
    }
  };

  useEffect(() => {
    if (!isCombinedApproval || loading || combinedLoadingMore || isCombinedWorkServerSearchEnabled) {
      return;
    }

    // If the first lazy slice has no needs-work rows, pull the next slice automatically.
    if (combinedNeedsFurtherWorkRecords.length > 0 || !combinedHasMoreRecords) {
      return;
    }

    const nextLimit = Math.min(COMBINED_QUEUE_MAX_FETCH_LIMIT, combinedFetchLimit + COMBINED_QUEUE_FETCH_STEP);
    if (nextLimit <= combinedFetchLimit) {
      return;
    }

    setCombinedLoadingMore(true);
    const previousCount = records.length;
    void loadRecords(tableReference, tableName ?? '', true, { combinedMaxRecords: nextLimit })
      .then(() => {
        setCombinedFetchLimit(nextLimit);
        if (useApprovalStore.getState().records.length <= previousCount) setCombinedExhausted(true);
      })
      .finally(() => {
        setCombinedLoadingMore(false);
      });
  }, [
    combinedFetchLimit,
    combinedHasMoreRecords,
    combinedLoadingMore,
    combinedNeedsFurtherWorkRecords.length,
    isCombinedApproval,
    isCombinedWorkServerSearchEnabled,
    loadRecords,
    loading,
    records.length,
    tableName,
    tableReference,
  ]);

  useEffect(() => {
    // An empty-looking ready list with known rows still on the server: pull the rest in once.
    if (!isCombinedApproval || !readinessSummary || loading || combinedLoadingMore || !combinedHasMoreRecords) {
      return;
    }
    if (combinedReadyForPublishingRecords.length >= readinessSummary.ready) {
      return;
    }

    const nextLimit = Math.min(COMBINED_QUEUE_MAX_FETCH_LIMIT, readinessSummary.total);
    if (nextLimit <= combinedFetchLimit) {
      return;
    }

    const previousCount = records.length;
    setCombinedLoadingMore(true);
    void loadRecords(tableReference, tableName ?? '', true, { combinedMaxRecords: nextLimit })
      .then(() => {
        setCombinedFetchLimit(nextLimit);
        if (useApprovalStore.getState().records.length <= previousCount) setCombinedExhausted(true);
      })
      .finally(() => {
        setCombinedLoadingMore(false);
      });
  }, [
    combinedFetchLimit,
    combinedHasMoreRecords,
    combinedLoadingMore,
    combinedReadyForPublishingRecords.length,
    isCombinedApproval,
    loadRecords,
    loading,
    readinessSummary,
    records.length,
    tableName,
    tableReference,
  ]);

  const updateQueueQuantity = async (record: AirtableRecord, nextQtyRaw: string) => {
    if (!qtyFieldName.trim()) {
      throw new Error('Quantity field is not configured for this listing queue.');
    }

    const normalizedQty = nextQtyRaw.trim();
    if (!/^\d+$/.test(normalizedQty)) {
      throw new Error('Quantity must be a whole number greater than or equal to 0.');
    }

    await updateRecordFromResolvedSource(
      tableReference,
      tableName,
      record.id,
      { [qtyFieldName]: Number.parseInt(normalizedQty, 10) },
      { typecast: true },
    );

    await loadRecords(tableReference, tableName ?? '', true);
  };

  const queuePanel = (
    <>
      {!hasTableReference && (
        <section className={errorSurfaceClass}>
          <p className="m-0 font-bold text-[var(--error-text)]">Listing approval source is not configured</p>
          <p className="mt-2 text-[var(--error-text)]/85">
            Set the table reference env variable for this page and refresh.
          </p>
        </section>
      )}

      {error && (
        <section className={errorSurfaceClass}>
          <p className="m-0 font-bold text-[var(--error-text)]">Error loading approval workflow</p>
          <p className="mt-2 text-[var(--error-text)]/85">{error}</p>
        </section>
      )}

      {hasTableReference && loading && records.length === 0 ? (
        isCombinedApproval ? (
          <AppPageSectionSurface flat>
            <LoadingSurface message="Loading listings..." />
          </AppPageSectionSurface>
        ) : (
          <section className={approvalQueueSurfaceClass}>
            <LoadingSurface message="Loading listings..." />
          </section>
        )
      ) : hasTableReference ? (
        <section className={isCombinedApproval ? '' : approvalQueueSurfaceClass}>
          {!isCombinedApproval ? (
            <AppPageStatSection
              stats={summaryStats}
              dividerBelow
              className="mb-4"
              actions={approvalChannel === 'shopify' ? (
                <AccentActionButton
                  onClick={() => {
                    void createNewShopifyListing();
                  }}
                  disabled={loading || saving || creatingShopifyListing}
                >
                  {creatingShopifyListing ? 'Creating Listing...' : 'New Shopify Listing'}
                </AccentActionButton>
              ) : undefined}
            />
          ) : null}

          {!isCombinedApproval ? (
            <QueueSearchToolbar
              searchAriaLabel={approvalChannel === 'shopify'
                ? 'Search Shopify listing queue'
                : 'Search eBay listing queue'}
              searchPlaceholder={approvalChannel === 'shopify'
                ? 'Search Shopify listings, brand, vendor, or workflow status…'
                : 'Search eBay listings, brand, vendor, or workflow status…'}
              searchValue={searchQuery}
              onSearchChange={setSearchQuery}
              className="mb-4"
            />
          ) : null}

          {supportsQuickFilters ? (
            <div className="mb-4 space-y-3">
              <div className="flex flex-wrap gap-2">
                {(['all', 'pending', 'ready', 'needs-fields', 'approved'] as const).map((filter) => {
                  const active = activeQuickFilter === filter;
                  const count = quickFilterCounts?.[filter] ?? 0;

                  return (
                    <button
                      key={filter}
                      type="button"
                      className={`${queueFilterButtonClass} ${active ? 'border-sky-400/35 bg-sky-500/15 text-[var(--chip-info-ink)]' : 'border-[var(--line)] bg-[var(--bg)] text-[var(--muted)] hover:border-sky-400/25 hover:text-[var(--ink)]'}`}
                      onClick={() => setActiveQuickFilter(filter)}
                      aria-pressed={active}
                    >
                      {quickFilterLabel(filter)} · {count}
                    </button>
                  );
                })}
              </div>

              {extraFilterDefinitions.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {extraFilterDefinitions.map((definition) => {
                    const active = activeExtraFilter === definition.id;
                    const count = extraFilterCounts?.[definition.id] ?? 0;

                    return (
                      <button
                        key={definition.id}
                        type="button"
                        className={`${queueFilterButtonClass} ${active ? 'border-emerald-400/35 bg-emerald-500/15 text-[var(--chip-success-ink)]' : 'border-[var(--line)] bg-[var(--bg)] text-[var(--muted)] hover:border-emerald-400/25 hover:text-[var(--ink)]'}`}
                        onClick={() => setActiveExtraFilter(active ? 'all' : definition.id)}
                        aria-pressed={active}
                      >
                        {definition.label} · {count}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
          ) : null}

          {!isCombinedApproval ? (
            <p className="m-0 mb-4 text-sm text-[var(--muted)]">
              <strong>{filteredRecords.length}</strong>
              {isFiltered ? ` of ${records.length}` : ''} listing rows {supportsQuickFilters || isFiltered ? 'shown' : 'loaded'}.
            </p>
          ) : null}

          {(supportsQuickFilters || searchQuery.trim().length > 0) && filteredRecords.length === 0 ? (
            <section className="rounded-lg border border-dashed border-[var(--line)] bg-[var(--bg)] px-4 py-8 text-center text-sm text-[var(--muted)]">
              No listing rows match the current filters.
            </section>
          ) : null}

          {filteredRecords.length > 0 && !isCombinedApproval ? (
            <ApprovalQueueTable
              records={filteredRecords}
              approvedFieldName={approvedFieldName}
              requiredFieldNames={requiredFieldNames}
              readinessColumns={[]}
              titleFieldName={titleFieldName}
              conditionFieldName=""
              formatFieldName={approvalChannel === 'ebay' ? '' : formatFieldName}
              priceFieldName={approvalChannel === 'shopify' ? '' : priceFieldName}
              vendorFieldName={vendorFieldName}
              qtyFieldName={approvalChannel === 'ebay' ? '' : qtyFieldName}
              openRecord={openRecord}
              onSelectRecord={onSelectRecord}
              onUpdateQty={approvalChannel === 'ebay' ? undefined : updateQueueQuantity}
            />
          ) : null}

          {isCombinedApproval && records.length > 0 ? (
            <FeatureSearchBar
              className="mb-5"
              keywords={featureKeywords}
              onKeywordsChange={setFeatureKeywords}
              includes={featureIncludes}
              onIncludesChange={setFeatureIncludes}
              loading={featureSearch.loading}
              resultCount={featureSearch.records?.length ?? null}
              error={featureSearch.error}
            />
          ) : null}

          {filteredRecords.length > 0 && isCombinedApproval ? (
            <div className="space-y-5">
              <AppPageSectionSurface flat id={COMBINED_QUEUE_SECTION_IDS['ready-for-publishing']} className="scroll-mt-32">
                <AppSectionTitle
                  title="Ready for Publishing"
                  className="mb-4"
                />
                <QueueSearchToolbar
                  className="mb-4"
                  searchAriaLabel="Search ready for publishing combined listings"
                  searchPlaceholder="Search ready items by title, vendor, SKU, brand, or workflow status…"
                  searchValue={combinedReadySearchQuery}
                  onSearchChange={setCombinedReadySearchQuery}
                  refreshLabel="Refresh listing approval queue"
                  refreshLoadingLabel="Refreshing listing approval queue"
                  refreshing={loading}
                  onRefresh={refreshQueue}
                  compactFilters
                />
                {filteredCombinedReadyForPublishingRecords.length > 0 ? (
                  <ApprovalQueueTable
                    records={filteredCombinedReadyForPublishingRecords}
                    approvedFieldName={approvedFieldName}
                    approvedWorkflowStatuses={COMBINED_APPROVED_WORKFLOW_STATUSES}
                    requiredFieldNames={requiredFieldNames}
                    workflowStatusFieldName="Workflow Status"
                    hideApprovedColumn
                    readinessColumns={[
                      { key: 'shopify', label: 'Shopify Ready', requiredFieldNames: shopifyRequiredFieldNames },
                      { key: 'ebay', label: 'eBay Ready', requiredFieldNames: ebayRequiredFieldNames },
                    ]}
                    titleFieldName={titleFieldName}
                    conditionFieldName=""
                    formatFieldName=""
                    priceFieldName={priceFieldName}
                    vendorFieldName={vendorFieldName}
                    qtyFieldName="SKU"
                    qtyColumnLabel="SKU"
                    openRecord={openRecord}
                    onSelectRecord={onSelectRecord}
                    sortMode={combinedReadySortMode}
                    onSortModeChange={setCombinedReadySortMode}
                    hasMoreRecords={combinedHasMoreRecords}
                    totalRecords={combinedReadyTotal}
                    loadingNextPage={combinedLoadingMore}
                    onRequestNextPage={requestMoreCombinedRecords}
                  />
                ) : (
                  <section className="rounded-lg border border-dashed border-[var(--line)] bg-[var(--bg)] px-4 py-8 text-center text-sm text-[var(--muted)]">
                    {combinedReadyForPublishingRecords.length === 0
                      ? 'No combined listing rows are currently ready for publishing.'
                      : 'No ready-for-publishing rows match this section search.'}
                  </section>
                )}
              </AppPageSectionSurface>

              <AppPageSectionSurface flat id={COMBINED_QUEUE_SECTION_IDS['needs-further-work']} className="scroll-mt-32">
                <AppSectionTitle
                  title="Needs Further Work"
                  className="mb-4"
                />
                <QueueSearchToolbar
                  className="mb-4"
                  searchAriaLabel="Search combined listings that need further work"
                  searchPlaceholder="Search rows needing work by title, vendor, SKU, brand, or workflow status…"
                  searchValue={combinedWorkSearchQuery}
                  onSearchChange={setCombinedWorkSearchQuery}
                  refreshLabel="Refresh listing approval queue"
                  refreshLoadingLabel="Refreshing listing approval queue"
                  refreshing={loading || combinedWorkServerSearchLoading}
                  onRefresh={refreshQueue}
                  filters={[{
                    ariaLabel: 'Filter combined listings that need further work by marketplace readiness',
                    value: combinedWorkWorkflowFilter,
                    options: combinedWorkWorkflowOptions,
                    onChange: setCombinedWorkWorkflowFilter,
                  }]}
                  compactFilters
                />
                {combinedWorkServerSearchError ? (
                  <section className="mb-3 rounded-lg border border-amber-400/35 bg-amber-500/10 px-3 py-2 text-sm text-[var(--chip-warning-ink)]">
                    {combinedWorkServerSearchError}
                  </section>
                ) : null}
                {filteredCombinedNeedsFurtherWorkRecords.length > 0 ? (
                  <ApprovalQueueTable
                    records={filteredCombinedNeedsFurtherWorkRecords}
                    approvedFieldName={approvedFieldName}
                    approvedWorkflowStatuses={COMBINED_APPROVED_WORKFLOW_STATUSES}
                    requiredFieldNames={requiredFieldNames}
                    workflowStatusFieldName="Workflow Status"
                    hideApprovedColumn
                    readinessColumns={[
                      { key: 'shopify', label: 'Shopify Ready', requiredFieldNames: shopifyRequiredFieldNames },
                      { key: 'ebay', label: 'eBay Ready', requiredFieldNames: ebayRequiredFieldNames },
                    ]}
                    titleFieldName={titleFieldName}
                    conditionFieldName=""
                    formatFieldName=""
                    priceFieldName={priceFieldName}
                    vendorFieldName={vendorFieldName}
                    qtyFieldName="SKU"
                    qtyColumnLabel="SKU"
                    openRecord={openRecord}
                    onSelectRecord={onSelectRecord}
                    sortMode={combinedWorkSortMode}
                    onSortModeChange={setCombinedWorkSortMode}
                    hasMoreRecords={combinedHasMoreRecords}
                    totalRecords={combinedWorkTotal}
                    loadingNextPage={combinedLoadingMore}
                    onRequestNextPage={requestMoreCombinedRecords}
                  />
                ) : (
                  <section className="rounded-lg border border-dashed border-[var(--line)] bg-[var(--bg)] px-4 py-8 text-center text-sm text-[var(--muted)]">
                    {combinedNeedsFurtherWorkRecords.length === 0
                      ? 'No combined listing rows currently need additional listing work.'
                      : 'No needs-further-work rows match this section search.'}
                  </section>
                )}
              </AppPageSectionSurface>
            </div>
          ) : null}
        </section>
      ) : null}
    </>
  );

  if (!isCombinedApproval) {
    return queuePanel;
  }

  return (
    <AppPageLayout>
      <WorkflowPageHeader
        eyebrow="Selling"
        title="Listings"
      />

      {hasTableReference && loading && records.length === 0 ? null : (
        <MainPageSectionNav
          ariaLabel="Combined listings sections"
          items={[
            ...combinedSectionItems.map((item) => ({ key: item.key as string, label: item.label })),
            ...(listingChannels?.channels ?? []),
          ]}
          activeKey={activeCombinedSectionKey as string}
          onSelect={(sectionKey) => {
            if (sectionKey === 'shopify' || sectionKey === 'ebay') {
              listingChannels?.navigate(sectionKey);
              return;
            }
            const sectionId = combinedSectionItems.find((item) => item.key === sectionKey)?.id;
            if (sectionId) {
              requestAnimationFrame(() => {
                scrollToSection(sectionId);
              });
            }
          }}
        />
      )}

      {queuePanel}
    </AppPageLayout>
  );
}
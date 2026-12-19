import { LoadingSurface } from '@/components/app/StateSurfaces';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { AirtableTabViewModel } from '@/app/appTabViewModels';
import { navLabel } from '@/app/appNavigation';
import { AppPageLayout } from '@/components/app/AppPageLayout';
import { EmptySurface } from '@/components/app/StateSurfaces';
import { WorkflowPageHeader } from '@/components/app/WorkflowPageHeader';
import { FeatureSearchBar } from '@/components/app/FeatureSearchBar';
import { useFeatureSearchRecords } from '@/hooks/useFeatureSearchRecords';
import { parseIncludedItemKeys, type IncludedItemKey } from '@shared/includedItems';
import { ListGridViewToggle, type ListGridView } from '@/components/app/ListGridViewToggle';
import { InventoryDirectoryListSection } from '@/components/tabs/airtable/InventoryDirectoryListSection';
import { WorkflowHubGridColumnPicker } from '@/components/tabs/airtable/WorkflowHubGridColumnPicker';
import { WorkflowHubGridFillBar } from '@/components/tabs/airtable/WorkflowHubGridFillBar';
import { WorkflowHubGridSaveBar, WorkflowHubGridSection } from '@/components/tabs/airtable/WorkflowHubGridSection';
import { useConfirmationDialog } from '@/hooks/useConfirmationDialog';
import { useUnsavedChangesPrompt } from '@/hooks/useUnsavedChangesPrompt';
import { useWorkflowHubGrid } from '@/hooks/useWorkflowHubGrid';
import {
  getInventoryDirectoryItemLabel,
  getInventoryDirectorySku,
  getInventoryDirectoryStatus,
  getInventoryDirectoryStorageLocation,
} from '@/services/inventoryDirectory';
import { getUsedGearOperationalPage, resolveUsedGearOperationalPath } from '@/services/usedGearOperationalRouting';
import { usePageAccess } from '@/hooks/usePageAccess';
import { loadWorkflowHubDirectory } from '@/services/usedGearQueue';
import type { UserRole } from '@/stores/auth/authTypes';
import type { AirtableRecord } from '@/types/airtable';

const INVENTORY_DIRECTORY_SEARCH_PARAM = 'inventoryDirectorySearch';
const INVENTORY_DIRECTORY_STATUS_PARAM = 'inventoryDirectoryStatus';
const INVENTORY_DIRECTORY_SORT_PARAM = 'inventoryDirectorySort';
const INVENTORY_DIRECTORY_FEATURES_PARAM = 'inventoryDirectoryFeatures';
const INVENTORY_DIRECTORY_INCLUDES_PARAM = 'inventoryDirectoryIncludes';
const INVENTORY_DIRECTORY_VIEW_PARAM = 'inventoryDirectoryView';

type InventoryDirectorySortMode = 'intake-newest' | 'intake-oldest' | 'sku-asc' | 'sku-desc';

const WORKFLOW_HUB_INTAKE_EDIT_BLOCKED_STATUSES = new Set([
  'Listed, Shopify',
  'Listed, eBay',
  'Stale Listing, Shopify',
  'Stale Listing, eBay',
  'Sold - Ready to Ship',
  'Shipped',
]);

function parseInventoryDirectorySortMode(search: string): InventoryDirectorySortMode {
  const value = new URLSearchParams(search).get(INVENTORY_DIRECTORY_SORT_PARAM);
  if (value === 'intake-oldest' || value === 'sku-asc' || value === 'sku-desc') {
    return value;
  }

  return 'intake-newest';
}

function getRecordIntakeTimestamp(record: AirtableRecord): number {
  const arrivalDate = typeof record.fields['Arrival Date'] === 'string' ? record.fields['Arrival Date'].trim() : '';
  const parsedArrival = arrivalDate ? Date.parse(arrivalDate) : Number.NaN;
  if (Number.isFinite(parsedArrival)) {
    return parsedArrival;
  }

  const createdTime = Date.parse(record.createdTime);
  return Number.isFinite(createdTime) ? createdTime : Number.POSITIVE_INFINITY;
}

interface AirtableTabProps {
  viewModel: AirtableTabViewModel;
  currentUserRole: UserRole;
  currentUserName: string;
  onAddNewRecord: () => void;
  onOpenManualIntake: (recordId: string) => void;
  onOpenTestingForm: (recordId: string) => void;
  onOpenPhotosForm: (recordId: string) => void;
  onOpenOperationalRecord: (recordId: string) => void;
  onOpenListingsRecord: (recordId: string) => void;
  onSelectRecord: (recordId: string) => void;
}

export function AirtableTab({
  viewModel,
  onOpenManualIntake,
  onOpenOperationalRecord,
  onSelectRecord,
}: AirtableTabProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const canAccessPage = usePageAccess();
  const [records, setRecords] = useState<AirtableRecord[]>([]);
  const [directoryError, setDirectoryError] = useState<string | null>(viewModel.error?.message ?? null);
  const [directoryLoading, setDirectoryLoading] = useState(true);
  const [directoryRefreshing, setDirectoryRefreshing] = useState(false);
  const inventoryDirectorySearch = useMemo(() => {
    const params = new URLSearchParams(location.search);
    return params.get(INVENTORY_DIRECTORY_SEARCH_PARAM) ?? '';
  }, [location.search]);
  const inventoryDirectoryStatusFilter = useMemo(() => {
    const params = new URLSearchParams(location.search);
    return params.get(INVENTORY_DIRECTORY_STATUS_PARAM) ?? 'all';
  }, [location.search]);
  const inventoryDirectorySortMode = useMemo(() => parseInventoryDirectorySortMode(location.search), [location.search]);
  const inventoryDirectoryFeatures = useMemo(
    () => new URLSearchParams(location.search).get(INVENTORY_DIRECTORY_FEATURES_PARAM) ?? '',
    [location.search],
  );
  const inventoryDirectoryIncludes = useMemo(
    () => parseIncludedItemKeys(new URLSearchParams(location.search).get(INVENTORY_DIRECTORY_INCLUDES_PARAM) ?? '').keys,
    [location.search],
  );
  const directoryView: ListGridView = new URLSearchParams(location.search).get(INVENTORY_DIRECTORY_VIEW_PARAM) === 'grid' ? 'grid' : 'list';
  // Rows saved from the grid, laid over both the directory and feature-search results until the next refresh.
  const [savedRecords, setSavedRecords] = useState<Record<string, AirtableRecord>>({});
  const handleGridRecordsSaved = useCallback((saved: AirtableRecord[]) => {
    setSavedRecords((current) => ({ ...current, ...Object.fromEntries(saved.map((record) => [record.id, record])) }));
  }, []);
  const grid = useWorkflowHubGrid(directoryView === 'grid', handleGridRecordsSaved);
  const { requestConfirmation, confirmationModal } = useConfirmationDialog();
  useUnsavedChangesPrompt({ when: grid.dirtyCellCount > 0, requestConfirmation, allowSamePath: true });
  const featureSearch = useFeatureSearchRecords(
    { keywords: inventoryDirectoryFeatures, includes: inventoryDirectoryIncludes },
    loadWorkflowHubDirectory,
  );

  const updateInventoryDirectoryRouteState = (update: (params: URLSearchParams) => void) => {
    const nextParams = new URLSearchParams(location.search);
    update(nextParams);

    const nextSearch = nextParams.toString();
    navigate({
      pathname: location.pathname,
      search: nextSearch ? `?${nextSearch}` : '',
      hash: '',
    }, { replace: true });
  };

  const handleInventoryDirectorySearchChange = (value: string) => {
    updateInventoryDirectoryRouteState((params) => {
      if (value.trim().length === 0) {
        params.delete(INVENTORY_DIRECTORY_SEARCH_PARAM);
      } else {
        params.set(INVENTORY_DIRECTORY_SEARCH_PARAM, value);
      }
    });
  };

  const handleInventoryDirectoryFeaturesChange = (value: string) => {
    updateInventoryDirectoryRouteState((params) => {
      if (value.trim().length === 0) {
        params.delete(INVENTORY_DIRECTORY_FEATURES_PARAM);
      } else {
        params.set(INVENTORY_DIRECTORY_FEATURES_PARAM, value);
      }
    });
  };

  const handleInventoryDirectoryIncludesChange = (value: IncludedItemKey[]) => {
    updateInventoryDirectoryRouteState((params) => {
      if (value.length === 0) {
        params.delete(INVENTORY_DIRECTORY_INCLUDES_PARAM);
      } else {
        params.set(INVENTORY_DIRECTORY_INCLUDES_PARAM, value.join(','));
      }
    });
  };

  const handleDirectoryViewChange = (value: ListGridView) => {
    updateInventoryDirectoryRouteState((params) => {
      if (value === 'list') params.delete(INVENTORY_DIRECTORY_VIEW_PARAM);
      else params.set(INVENTORY_DIRECTORY_VIEW_PARAM, value);
    });
  };

  const handleInventoryDirectoryStatusFilterChange = (value: string) => {
    updateInventoryDirectoryRouteState((params) => {
      if (value === 'all') {
        params.delete(INVENTORY_DIRECTORY_STATUS_PARAM);
      } else {
        params.set(INVENTORY_DIRECTORY_STATUS_PARAM, value);
      }
    });
  };

  const handleInventoryDirectorySortModeChange = (value: InventoryDirectorySortMode) => {
    updateInventoryDirectoryRouteState((params) => {
      if (value === 'intake-newest') {
        params.delete(INVENTORY_DIRECTORY_SORT_PARAM);
      } else {
        params.set(INVENTORY_DIRECTORY_SORT_PARAM, value);
      }
    });
  };

  useEffect(() => {
    const nextParams = new URLSearchParams(location.search);
    let changed = false;

    [
      'workflowPendingReviewSearch',
      'workflowProgressSearch',
      'workflowPendingReviewGroup',
      'workflowProgressGroup',
      'workflowPendingReviewSort',
      'workflowProgressSort',
    ].forEach((paramName) => {
      if (nextParams.has(paramName)) {
        nextParams.delete(paramName);
        changed = true;
      }
    });

    const shouldClearHash = location.hash === '#used-gear-pending-review' || location.hash === '#used-gear-progress-queue';
    if (!changed && !shouldClearHash) {
      return;
    }

    navigate({
      pathname: location.pathname,
      search: nextParams.toString() ? `?${nextParams.toString()}` : '',
      hash: shouldClearHash ? '' : location.hash,
    }, { replace: true });
  }, [location.hash, location.pathname, location.search, navigate]);

  useEffect(() => {
    let cancelled = false;

    const loadDirectoryData = async () => {
      setDirectoryLoading(true);
      setDirectoryError(null);

      try {
        const data = await loadWorkflowHubDirectory();
        if (cancelled) return;
        setRecords(data);
      } catch (error) {
        if (cancelled) return;
        setDirectoryError(error instanceof Error ? error.message : 'Unable to load the Workflow Hub directory.');
      } finally {
        if (!cancelled) {
          setDirectoryLoading(false);
        }
      }
    };

    void loadDirectoryData();

    return () => {
      cancelled = true;
    };
  }, []);

  const statusOptions = useMemo(
    () => Array.from(new Set(records
      .map((record) => getInventoryDirectoryStatus(record.fields))
      .filter((value): value is string => value.trim().length > 0)))
      .sort((left, right) => left.localeCompare(right)),
    [records],
  );

  const filteredRecords = useMemo(() => {
    const normalizedSearch = inventoryDirectorySearch.trim().toLowerCase();

    // A feature search reads every row on the server; the status and text filters below still apply to its results.
    const sourceRecords = (featureSearch.active ? featureSearch.records ?? [] : records).map((record) => savedRecords[record.id] ?? record);
    const nextRecords = sourceRecords.filter((record) => {
      const status = getInventoryDirectoryStatus(record.fields);
      if (inventoryDirectoryStatusFilter !== 'all' && status !== inventoryDirectoryStatusFilter) {
        return false;
      }

      if (!normalizedSearch) {
        return true;
      }

      const haystack = [
        getInventoryDirectorySku(record.fields),
        getInventoryDirectoryItemLabel(record.fields),
        record.fields['Component Type'],
        record.fields['Workflow Source'],
        getInventoryDirectoryStorageLocation(record.fields),
        status,
      ]
        .flatMap((value) => Array.isArray(value) ? value : [value])
        .filter((value): value is string => typeof value === 'string')
        .join(' ')
        .toLowerCase();

      return haystack.includes(normalizedSearch);
    });

    if (inventoryDirectorySortMode === 'sku-asc' || inventoryDirectorySortMode === 'sku-desc') {
      const direction = inventoryDirectorySortMode === 'sku-asc' ? 1 : -1;
      return [...nextRecords].sort((left, right) => {
        const leftSku = getInventoryDirectorySku(left.fields);
        const rightSku = getInventoryDirectorySku(right.fields);
        const skuCompare = leftSku.localeCompare(rightSku, undefined, { numeric: true, sensitivity: 'base' });
        if (skuCompare !== 0) {
          return skuCompare * direction;
        }

        return getRecordIntakeTimestamp(right) - getRecordIntakeTimestamp(left);
      });
    }

    if (inventoryDirectorySortMode === 'intake-oldest') {
      return [...nextRecords].sort((left, right) => getRecordIntakeTimestamp(left) - getRecordIntakeTimestamp(right));
    }

    return [...nextRecords].sort((left, right) => getRecordIntakeTimestamp(right) - getRecordIntakeTimestamp(left));
  }, [featureSearch.active, featureSearch.records, inventoryDirectorySearch, inventoryDirectorySortMode, inventoryDirectoryStatusFilter, records, savedRecords]);

  const selectedVisibleCount = useMemo(
    () => filteredRecords.filter((record) => grid.selectedIds.has(record.id)).length,
    [filteredRecords, grid.selectedIds],
  );

  const loadDirectoryData = async () => {
    setDirectoryRefreshing(true);
    setDirectoryError(null);

    try {
      const data = await loadWorkflowHubDirectory();
      setRecords(data);
      setSavedRecords({});
    } catch (error) {
      setDirectoryError(error instanceof Error ? error.message : 'Unable to refresh the Workflow Hub directory.');
    } finally {
      setDirectoryRefreshing(false);
    }
  };

  const getWorkflowHubIntakeEditLabel = (record: AirtableRecord): string | null => {
    if (!canAccessPage('manual-intake')) return null;
    const status = getInventoryDirectoryStatus(record.fields ?? {});
    return WORKFLOW_HUB_INTAKE_EDIT_BLOCKED_STATUSES.has(status) ? null : 'Edit Intake';
  };

  // No button for a stage page the user cannot open (testers and photographers only have their own).
  const getWorkflowHubNextStepLabel = (record: AirtableRecord): string | null => {
    const nextPath = resolveUsedGearOperationalPath(record.id, record.fields);
    if (!canAccessPage(getUsedGearOperationalPage(nextPath))) {
      return null;
    }

    if (nextPath.startsWith('/parking-lot/arrival/')) {
      return 'Open Parking Lot';
    }

    if (nextPath.startsWith('/parking-lot/')) {
      return 'Open Parking Lot Review';
    }

    if (nextPath.startsWith('/testing/')) {
      return 'Open Testing';
    }

    if (nextPath.startsWith('/photography/')) {
      return 'Open Photography';
    }

    if (nextPath.startsWith('/trash-review/')) {
      return 'Open Trash Review';
    }

    if (nextPath.startsWith('/listings/')) {
      return 'Open Listings';
    }

    return 'Open Next Step';
  };

  return (
    <AppPageLayout>
      <WorkflowPageHeader
        eyebrow="Processing"
        title={navLabel('inventory')}
      />

      {directoryError ? (
        <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-4 py-3 text-sm text-[var(--chip-warning-ink)]">
          {directoryError}
        </div>
      ) : null}

      <section id="inventory-directory-list" className="space-y-4">
        {directoryLoading && records.length === 0 ? (
          <LoadingSurface message="Loading Workflow Hub directory..." />
        ) : null}

        {directoryError && records.length === 0 ? (
          <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-4 py-4 text-sm text-[var(--chip-warning-ink)]">
            <p className="m-0 font-semibold">Workflow Hub directory is currently unavailable.</p>
            <p className="mt-2 mb-0">{directoryError}</p>
          </div>
        ) : null}

          {!directoryLoading && !directoryError && records.length === 0 ? (
            <EmptySurface title="No workflow rows found" message="The Workflow Hub currently has no rows in this table.">
              <p className="mt-3 text-sm text-[var(--muted)]">
                Next route: start in Parking Lot for customer-submitted intake, or open Intake when staff needs to create the first manual operational row inside the app.
              </p>
            </EmptySurface>
          ) : null}

          {records.length > 0 ? (
            <FeatureSearchBar
              keywords={inventoryDirectoryFeatures}
              onKeywordsChange={handleInventoryDirectoryFeaturesChange}
              includes={inventoryDirectoryIncludes}
              onIncludesChange={handleInventoryDirectoryIncludesChange}
              loading={featureSearch.loading}
              resultCount={featureSearch.records?.length ?? null}
              error={featureSearch.error}
            />
          ) : null}

          {records.length > 0 ? (
            <InventoryDirectoryListSection
              records={filteredRecords}
              totalCount={records.length}
              searchTerm={inventoryDirectorySearch}
              statusFilter={inventoryDirectoryStatusFilter}
              sortMode={inventoryDirectorySortMode}
              statusOptions={statusOptions}
              refreshing={directoryRefreshing}
              onSearchTermChange={handleInventoryDirectorySearchChange}
              onStatusFilterChange={handleInventoryDirectoryStatusFilterChange}
              onSortModeChange={handleInventoryDirectorySortModeChange}
              onRefresh={() => {
                void loadDirectoryData();
              }}
              getNextStepLabel={getWorkflowHubNextStepLabel}
              onOpenNextStep={(record) => onOpenOperationalRecord(record.id)}
              getSecondaryActionLabel={getWorkflowHubIntakeEditLabel}
              onOpenSecondaryAction={(record) => onOpenManualIntake(record.id)}
              secondaryActionIcon="edit"
              selectRecordIcon="eye"
              onSelectRecord={onSelectRecord}
              toolbarActions={(
                <>
                  {directoryView === 'grid' && grid.allColumns.length > 0 ? (
                    <WorkflowHubGridColumnPicker
                      available={grid.allColumns}
                      visible={grid.columns}
                      disabled={grid.dirtyCellCount > 0}
                      onChange={grid.chooseColumns}
                    />
                  ) : null}
                  <ListGridViewToggle value={directoryView} onChange={handleDirectoryViewChange} disabled={grid.dirtyCellCount > 0} />
                </>
              )}
              renderPage={directoryView === 'grid' ? (pagedRecords) => (
                <>
                  <WorkflowHubGridSaveBar
                    dirtyCellCount={grid.dirtyCellCount}
                    dirtyRowCount={Object.keys(grid.drafts).length}
                    saving={grid.saving}
                    saveMessage={grid.saveMessage}
                    onSave={() => { void grid.saveAll(); }}
                    onDiscard={grid.discard}
                  />
                  <WorkflowHubGridFillBar
                    columns={grid.columns}
                    selectedCount={selectedVisibleCount}
                    hiddenSelectedCount={grid.selectedIds.size - selectedVisibleCount}
                    disabled={grid.saving}
                    onFill={(column, value) => grid.fill(column, value, filteredRecords)}
                    onClearSelection={() => grid.setRowsSelected([...grid.selectedIds], false)}
                  />
                  <WorkflowHubGridSection
                    records={pagedRecords}
                    columns={grid.columns}
                    loading={grid.loading}
                    metadataError={grid.metadataError}
                    drafts={grid.drafts}
                    rowErrors={grid.rowErrors}
                    saving={grid.saving}
                    pasteMessage={grid.pasteMessage}
                    selectedIds={grid.selectedIds}
                    onRowsSelected={grid.setRowsSelected}
                    onCellChange={grid.setCell}
                    onPasteBlock={grid.paste}
                  />
                </>
              ) : undefined}
            />
          ) : null}
        </section>
        {confirmationModal}
      </AppPageLayout>
  );
}

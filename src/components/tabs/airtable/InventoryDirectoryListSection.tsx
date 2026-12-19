import { useEffect, useState, type ReactNode } from 'react';
import { CompactIconActionButton } from '@/components/app/CompactIconActionButton';
import { ListPager } from '@/components/app/ListPager';
import { IntakeItemsMatrix, type IntakeItemsMatrixColumn } from '@/components/app/IntakeItemsMatrix';
import { QueueSearchToolbar } from '@/components/app/QueueSearchToolbar';
import { SortableColumnLabel } from '@/components/app/SortableColumnLabel';
import { getWorkflowStatusChipClasses } from '@/components/app/workflowStatusChips';
import type { AirtableRecord } from '@/types/airtable';
import {
  displayInventoryValue,
  getInventoryDirectoryItemLabel,
  getInventoryDirectorySku,
  getInventoryDirectoryStatus,
  getInventoryDirectoryStorageLocation,
} from '@/services/inventoryDirectory';
import { WorkflowSourceBadge } from '@/components/tabs/airtable/WorkflowSourceBadge';

interface InventoryDirectoryListSectionProps {
  records: AirtableRecord[];
  totalCount: number;
  searchTerm: string;
  statusFilter: string;
  sortMode: 'intake-newest' | 'intake-oldest' | 'sku-asc' | 'sku-desc';
  statusOptions: string[];
  refreshing?: boolean;
  onSearchTermChange: (value: string) => void;
  onStatusFilterChange: (value: string) => void;
  onSortModeChange: (value: 'intake-newest' | 'intake-oldest' | 'sku-asc' | 'sku-desc') => void;
  onRefresh?: () => void;
  onSelectRecord: (recordId: string) => void;
  getNextStepLabel?: (record: AirtableRecord) => string | null;
  onOpenNextStep?: (record: AirtableRecord) => void;
  getSecondaryActionLabel?: (record: AirtableRecord) => string | null;
  onOpenSecondaryAction?: (record: AirtableRecord) => void;
  secondaryActionIcon?: 'open' | 'group' | 'check' | 'truck' | 'form' | 'edit' | 'eye';
  selectRecordLabel?: string;
  selectRecordIcon?: 'open' | 'group' | 'check' | 'truck' | 'form' | 'edit' | 'eye';
  searchAriaLabel?: string;
  searchPlaceholder?: string;
  refreshLabel?: string;
  refreshLoadingLabel?: string;
  resultLabel?: string;
  emptyMessage?: string;
  getItemLabel?: (record: AirtableRecord) => string;
  /** Extra controls at the end of the search toolbar, such as the List | Grid toggle. */
  toolbarActions?: ReactNode;
  /** When set, replaces the list rows with this view of the current page (the grid, #31). */
  renderPage?: (pagedRecords: AirtableRecord[]) => ReactNode;
}

const PAGE_SIZE = 30;

const intakeDateFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});

function getRecordIntakeTimestamp(record: AirtableRecord): number {
  const arrivalDate = typeof record.fields['Arrival Date'] === 'string' ? record.fields['Arrival Date'].trim() : '';
  const parsedArrival = arrivalDate ? Date.parse(arrivalDate) : Number.NaN;
  if (Number.isFinite(parsedArrival)) {
    return parsedArrival;
  }

  const createdTime = Date.parse(record.createdTime);
  return Number.isFinite(createdTime) ? createdTime : Number.POSITIVE_INFINITY;
}

function formatIntakeDate(record: AirtableRecord): string {
  const intakeTimestamp = getRecordIntakeTimestamp(record);
  if (Number.isFinite(intakeTimestamp)) {
    return intakeDateFormatter.format(new Date(intakeTimestamp));
  }

  return 'Unknown';
}

export function InventoryDirectoryListSection({
  records,
  totalCount,
  searchTerm,
  statusFilter,
  sortMode,
  statusOptions,
  refreshing = false,
  onSearchTermChange,
  onStatusFilterChange,
  onSortModeChange,
  onRefresh,
  onSelectRecord,
  getNextStepLabel,
  onOpenNextStep,
  getSecondaryActionLabel,
  onOpenSecondaryAction,
  secondaryActionIcon = 'edit',
  selectRecordLabel = 'Open Workflow Snapshot',
  selectRecordIcon = 'open',
  searchAriaLabel = 'Search inventory',
  searchPlaceholder = 'Search by SKU, make, model, source, storage location, or status',
  refreshLabel = 'Refresh Workflow Hub directory',
  refreshLoadingLabel = 'Refreshing Workflow Hub directory',
  resultLabel = 'workflow rows',
  emptyMessage = 'No workflow rows match the current search and status filters.',
  getItemLabel = (record) => getInventoryDirectoryItemLabel(record.fields),
  toolbarActions,
  renderPage,
}: InventoryDirectoryListSectionProps) {
  const [page, setPage] = useState(1);
  // Back to page 1 when the filters change, not when a grid save swaps in updated rows.
  useEffect(() => {
    setPage(1);
  }, [records.length, searchTerm, statusFilter, sortMode]);

  const pagedRecords = records.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const nextSkuSortMode = sortMode === 'sku-asc' ? 'sku-desc' : 'sku-asc';
  const nextIntakeSortMode = sortMode === 'intake-oldest' ? 'intake-newest' : 'intake-oldest';

  const columns: IntakeItemsMatrixColumn<AirtableRecord>[] = [
    {
      key: 'sku',
      label: (
        <SortableColumnLabel
          label="SKU"
          active={sortMode === 'sku-asc' || sortMode === 'sku-desc'}
          direction={sortMode === 'sku-asc' ? 'asc' : sortMode === 'sku-desc' ? 'desc' : null}
          onClick={() => onSortModeChange(nextSkuSortMode)}
          ariaLabel="Sort workflow hub directory by SKU"
        />
      ),
      width: '9rem',
      renderCell: (record) => <span className="font-medium text-[var(--ink)]">{displayInventoryValue(getInventoryDirectorySku(record.fields))}</span>,
    },
    {
      key: 'item',
      label: 'Item',
      width: 'minmax(0,1.55fr)',
      renderCell: (record) => <div className="min-w-0 truncate text-sm text-[var(--ink)]">{displayInventoryValue(getItemLabel(record))}</div>,
    },
    {
      key: 'source',
      label: 'Source',
      width: '9rem',
      renderCell: (record) => <WorkflowSourceBadge value={record.fields['Workflow Source']} />,
    },
    {
      key: 'status',
      label: 'Status',
      width: '14rem',
      renderCell: (record) => {
        const statusLabel = displayInventoryValue(getInventoryDirectoryStatus(record.fields)) || 'Unknown';

        return (
          <div className="min-w-0">
            <span className={`${getWorkflowStatusChipClasses(statusLabel)} overflow-hidden text-ellipsis`} title={statusLabel}>
              {statusLabel}
            </span>
          </div>
        );
      },
    },
    {
      key: 'storage',
      label: 'Storage',
      width: '9rem',
      renderCell: (record) => {
        const storageLocation = getInventoryDirectoryStorageLocation(record.fields);
        return storageLocation
          ? <div className="min-w-0 truncate text-xs text-[var(--ink)]" title={storageLocation}>{storageLocation}</div>
          : <span className="text-xs text-[var(--muted)]">—</span>;
      },
    },
    {
      key: 'intake',
      label: (
        <SortableColumnLabel
          label="Intake"
          active={sortMode === 'intake-newest' || sortMode === 'intake-oldest'}
          direction={sortMode === 'intake-oldest' ? 'asc' : 'desc'}
          onClick={() => onSortModeChange(nextIntakeSortMode)}
          ariaLabel="Sort workflow hub directory by intake date"
        />
      ),
      width: '8rem',
      renderCell: (record) => <span className="text-xs text-[var(--muted)]">{formatIntakeDate(record)}</span>,
    },
    {
      key: 'actions',
      label: 'Actions',
      width: '11rem',
      align: 'right',
      renderCell: (record) => {
        const nextStepLabel = getNextStepLabel?.(record) ?? null;
        const secondaryActionLabel = getSecondaryActionLabel?.(record) ?? null;

        return (
          <div className="flex flex-wrap justify-end gap-1.5">
            {nextStepLabel && onOpenNextStep ? (
              <CompactIconActionButton label={nextStepLabel} variant="small-secondary" icon="open" onClick={() => onOpenNextStep(record)} />
            ) : null}
            {secondaryActionLabel && onOpenSecondaryAction ? (
              <CompactIconActionButton label={secondaryActionLabel} variant="small-secondary" icon={secondaryActionIcon} onClick={() => onOpenSecondaryAction(record)} />
            ) : null}
            <CompactIconActionButton label={selectRecordLabel} variant="small-secondary" icon={selectRecordIcon} onClick={() => onSelectRecord(record.id)} />
          </div>
        );
      },
    },
  ];

  return (
    <section>
      <QueueSearchToolbar
        className="mb-4"
        searchAriaLabel={searchAriaLabel}
        searchPlaceholder={searchPlaceholder}
        searchValue={searchTerm}
        onSearchChange={onSearchTermChange}
        refreshLabel={refreshLabel}
        refreshLoadingLabel={refreshLoadingLabel}
        refreshing={refreshing}
        onRefresh={onRefresh}
        compactFilters
        actions={toolbarActions}
        filters={[
          {
            ariaLabel: 'Filter inventory by status',
            value: statusFilter,
            onChange: onStatusFilterChange,
            options: [
              { value: 'all', label: 'All Statuses' },
              ...statusOptions.map((status) => ({ value: status, label: status })),
            ],
          },
        ]}
      />

      <p className="mb-3 text-sm text-[var(--muted)]">
        Showing <strong>{records.length}</strong> of <strong>{totalCount}</strong> {resultLabel}
      </p>

      {records.length > 0 ? (
        renderPage ? renderPage(pagedRecords) : (
          <div className="overflow-x-auto">
            <IntakeItemsMatrix items={pagedRecords} columns={columns} getItemKey={(record) => record.id} />
          </div>
        )
      ) : (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--bg)] px-4 py-5 text-center text-sm text-[var(--muted)]">
          {emptyMessage}
        </div>
      )}

      <ListPager page={page} pageSize={PAGE_SIZE} totalItems={records.length} onPageChange={setPage} />
    </section>
  );
}
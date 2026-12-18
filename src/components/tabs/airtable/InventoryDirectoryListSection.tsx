import { useEffect, useState } from 'react';
import { InventoryItemPanel, InventoryPhotoCards } from '@/components/tabs/airtable/InventoryPhotoCards';
import { getConfiguredRecord } from '@/services/app-api/airtable';
import { CompactIconActionButton } from '@/components/app/CompactIconActionButton';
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
} from '@/services/inventoryDirectory';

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
}

const PAGE_SIZE = 30;

/** Read one workflow record in full (with photos) for the side panel. */
const loadFullRecord = (recordId: string) => getConfiguredRecord('used-gear-workflow', recordId);
const VIEW_MODE_KEY = 'signalPath.hubViewMode';
type HubViewMode = 'cards' | 'table';

function loadViewMode(): HubViewMode {
  try { return window.localStorage.getItem(VIEW_MODE_KEY) === 'table' ? 'table' : 'cards'; } catch { return 'cards'; }
}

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

function renderWorkflowSource(value: unknown) {
  const sourceLabel = displayInventoryValue(value);
  if (!sourceLabel) {
    return <span className="text-xs text-[var(--muted)]/60">-</span>;
  }

  return (
    <span className="inline-flex rounded-full border border-[var(--line)] bg-[var(--panel)] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--muted)]">
      {sourceLabel}
    </span>
  );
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
  searchPlaceholder = 'Search by SKU, make, model, source, or status',
  refreshLabel = 'Refresh Workflow Hub directory',
  refreshLoadingLabel = 'Refreshing Workflow Hub directory',
  resultLabel = 'workflow rows',
  emptyMessage = 'No workflow rows match the current search and status filters.',
  getItemLabel = (record) => getInventoryDirectoryItemLabel(record.fields),
}: InventoryDirectoryListSectionProps) {
  const [page, setPage] = useState(1);
  const [viewMode, setViewMode] = useState<HubViewMode>(loadViewMode);
  const [openRecordId, setOpenRecordId] = useState<string | null>(null);
  const openRecord = openRecordId ? records.find((record) => record.id === openRecordId) ?? null : null;

  function changeViewMode(mode: HubViewMode) {
    setViewMode(mode);
    try { window.localStorage.setItem(VIEW_MODE_KEY, mode); } catch { /* preference is optional */ }
  }

  useEffect(() => {
    setPage(1);
  }, [records]);

  const totalPages = Math.ceil(records.length / PAGE_SIZE);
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
      renderCell: (record) => renderWorkflowSource(record.fields['Workflow Source']),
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

      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="m-0 text-sm text-[var(--muted)]">
          Showing <strong>{records.length}</strong> of <strong>{totalCount}</strong> {resultLabel}
        </p>
        <div role="group" aria-label="View as" className="inline-flex rounded-lg border border-[var(--line)] p-0.5">
          {(['cards', 'table'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              aria-pressed={viewMode === mode}
              onClick={() => changeViewMode(mode)}
              className={`rounded-md px-3 py-1 text-xs font-semibold capitalize ${viewMode === mode ? 'bg-[var(--accent)] text-[var(--accent-ink)]' : 'text-[var(--muted)] hover:text-[var(--ink)]'}`}
            >
              {mode === 'cards' ? 'Photos' : 'Table'}
            </button>
          ))}
        </div>
      </div>

      {records.length > 0 && viewMode === 'cards' ? (
        <InventoryPhotoCards
          records={pagedRecords}
          selectedId={openRecordId}
          getItemLabel={getItemLabel}
          getSourceLabel={(record) => displayInventoryValue(record.fields['Workflow Source'])}
          getIntakeLabel={formatIntakeDate}
          onOpen={(record) => setOpenRecordId(record.id)}
        />
      ) : records.length > 0 ? (
        <div className="overflow-x-auto">
          <IntakeItemsMatrix items={pagedRecords} columns={columns} getItemKey={(record) => record.id} />
        </div>
      ) : (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--bg)] px-4 py-5 text-center text-sm text-[var(--muted)]">
          {emptyMessage}
        </div>
      )}

      {totalPages > 1 ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-[var(--muted)]">
            Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, records.length)} of {records.length}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-1.5 text-sm text-[var(--ink)] transition hover:border-[var(--accent)]/45 hover:bg-[var(--line)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              ← Prev
            </button>
            <span className="min-w-[6rem] text-center text-sm text-[var(--muted)]">
              Page {page} of {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-1.5 text-sm text-[var(--ink)] transition hover:border-[var(--accent)]/45 hover:bg-[var(--line)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next →
            </button>
          </div>
        </div>
      ) : null}

      {openRecord ? (
        <InventoryItemPanel
          record={openRecord}
          itemLabel={displayInventoryValue(getItemLabel(openRecord)) || 'Untitled item'}
          sourceLabel={displayInventoryValue(openRecord.fields['Workflow Source'])}
          intakeLabel={formatIntakeDate(openRecord)}
          nextStepLabel={getNextStepLabel?.(openRecord) ?? null}
          onNextStep={onOpenNextStep ? () => { setOpenRecordId(null); onOpenNextStep(openRecord); } : undefined}
          secondaryLabel={getSecondaryActionLabel?.(openRecord) ?? null}
          onSecondary={onOpenSecondaryAction ? () => { setOpenRecordId(null); onOpenSecondaryAction(openRecord); } : undefined}
          openLabel={selectRecordLabel}
          onOpen={() => { setOpenRecordId(null); onSelectRecord(openRecord.id); }}
          onClose={() => setOpenRecordId(null)}
          loadRecord={loadFullRecord}
        />
      ) : null}
    </section>
  );
}
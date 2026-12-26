import { LoadingSurface } from '@/components/app/StateSurfaces';
import { useEffect, useMemo, useState } from 'react';
import { AppPageSectionSurface } from '@/components/app/AppPageSectionSurface';
import { AppSectionTitle } from '@/components/app/AppSectionTitle';
import { CompactIconActionButton } from '@/components/app/CompactIconActionButton';
import { IntakeItemsMatrix, type IntakeItemsMatrixColumn, type IntakeItemsMatrixGroup } from '@/components/app/IntakeItemsMatrix';
import { QueueSearchToolbar } from '@/components/app/QueueSearchToolbar';
import { SortableColumnLabel } from '@/components/app/SortableColumnLabel';
import { EmptySurface } from '@/components/app/StateSurfaces';
import { getWorkflowStatusChipClasses } from '@/components/app/workflowStatusChips';
import {
  getParkingLotEffectiveStatus,
  getParkingLotGroupSkus,
  getParkingLotGroupSubmittedBy,
  getParkingLotItemTitle,
  getParkingLotStatusLabel,
  getParkingLotSubmittedBy,
  getSharedGroupValue,
} from '@/components/tabs/records/usedGearParkingLotPresentation';
import { displayInventoryValue } from '@/services/inventoryDirectory';
import { groupUsedGearWorkflowRecords, isParkingLotArrivalStageStatus, loadParkingLotQueue, type UsedGearWorkflowGroup } from '@/services/usedGearQueue';
import type { ListingRecord } from '@/types/records';
import { WorkflowSourceBadge } from '@/components/tabs/records/WorkflowSourceBadge';
import { getWorkflowSourceLabel } from '@/components/tabs/records/workflowSourceLabel';
import { ParkingLotBatchToggle, ParkingLotCollapsedItem, ParkingLotMixedValue } from '@/components/tabs/records/ParkingLotBatchRow';

/** Which intake items a list shows (#30): Quote Requests waiting for review, or accepted gear awaiting delivery. */
export type IntakeQueueStage = 'pending-review' | 'accepted';

export interface UsedGearParkingLotSectionProps {
  currentUserName: string;
  /** Omitted: every Pending Review and accepted item. */
  stage?: IntakeQueueStage;
  onOpenGroupReview?: (group: UsedGearWorkflowGroup) => void;
  onOpenReviewRecord: (record: ListingRecord) => void;
  showSectionIntro?: boolean;
  searchTerm?: string;
  onSearchTermChange?: (value: string) => void;
  sortMode?: UsedGearParkingLotSortMode;
  onSortModeChange?: (value: UsedGearParkingLotSortMode) => void;
  sourceFilter?: string;
  onSourceFilterChange?: (value: string) => void;
}

export type UsedGearParkingLotSortMode = 'group-label' | 'newest' | 'oldest' | 'arrival-date' | 'make-model';

function recordSearchText(record: ListingRecord): string {
  return [
    record.fields.SKU,
    record.fields.Make,
    record.fields.Model,
    record.fields['Workflow Source'],
    record.fields['Acquired From'],
    getWorkflowSourceLabel(record.fields['Workflow Source']),
    record.fields['Workflow Status'],
  ]
    .flatMap((value) => Array.isArray(value) ? value : [value])
    .filter((value): value is string => typeof value === 'string')
    .join(' ')
    .toLowerCase();
}

function stringFieldValue(record: ListingRecord, fieldName: string): string {
  const value = record.fields[fieldName];
  return typeof value === 'string' ? value : '';
}

function arrivalTimestamp(record: ListingRecord): number {
  const rawValue = stringFieldValue(record, 'Arrival Date');
  const parsed = rawValue ? Date.parse(rawValue) : Number.NaN;
  return Number.isFinite(parsed) ? parsed : Number.POSITIVE_INFINITY;
}

function makeModelSortValue(record: ListingRecord): string {
  return `${stringFieldValue(record, 'Make')} ${stringFieldValue(record, 'Model')} ${stringFieldValue(record, 'SKU')}`.trim().toLowerCase();
}

const intakeDateFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});

function getRecordIntakeTimestamp(record: ListingRecord): number {
  const arrivalDate = stringFieldValue(record, 'Arrival Date');
  const parsedArrival = arrivalDate ? Date.parse(arrivalDate) : Number.NaN;
  if (Number.isFinite(parsedArrival)) {
    return parsedArrival;
  }

  const createdTime = Date.parse(record.createdTime);
  return Number.isFinite(createdTime) ? createdTime : Number.POSITIVE_INFINITY;
}

function formatIntakeDate(record: ListingRecord): string {
  const intakeTimestamp = getRecordIntakeTimestamp(record);
  if (Number.isFinite(intakeTimestamp)) {
    return intakeDateFormatter.format(new Date(intakeTimestamp));
  }

  return 'Unknown';
}

/** Quote Requests items are all Pending Review and almost never have a SKU yet, so these columns would only repeat. */
const QUOTE_REQUESTS_HIDDEN_COLUMNS: ReadonlySet<string> = new Set(['sku', 'status']);

function renderStatusChip(record: ListingRecord) {
  const rawStatus = getParkingLotEffectiveStatus(record) || 'Unknown';
  return <span className={getWorkflowStatusChipClasses(rawStatus)}>{getParkingLotStatusLabel(record) || 'Unknown'}</span>;
}

function renderSubmittedBy(submittedBy: string) {
  return submittedBy
    ? <span className="block truncate text-sm text-[var(--ink)]" title={submittedBy}>{submittedBy}</span>
    : <span className="text-xs text-[var(--muted)]/60">-</span>;
}

function renderIntakeDate(record: ListingRecord) {
  return <span className="text-xs text-[var(--muted)]">{formatIntakeDate(record)}</span>;
}

function getSourceValue(record: ListingRecord): string {
  return displayInventoryValue(record.fields['Workflow Source']);
}

function getLatestIntakeRecord(records: ListingRecord[]): ListingRecord {
  return records.reduce((latest, record) => (getRecordIntakeTimestamp(record) > getRecordIntakeTimestamp(latest) ? record : latest));
}

function isInStage(record: ListingRecord, stage: IntakeQueueStage | undefined): boolean {
  if (!stage) return true;
  // The status the list shows, so an old Pending Review row with acceptance markers sits with accepted gear.
  const status = getParkingLotEffectiveStatus(record);
  return stage === 'pending-review' ? status === 'Pending Review' : isParkingLotArrivalStageStatus(status);
}

export function UsedGearParkingLotSection({
  stage,
  onOpenGroupReview,
  onOpenReviewRecord,
  showSectionIntro = true,
  searchTerm: controlledSearchTerm,
  onSearchTermChange,
  sortMode: controlledSortMode,
  onSortModeChange,
  sourceFilter: controlledSourceFilter,
  onSourceFilterChange,
}: UsedGearParkingLotSectionProps) {
  const listName = stage === 'pending-review' ? 'Quote Requests' : 'Parking Lot';
  const [records, setRecords] = useState<ListingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uncontrolledSearchTerm, setUncontrolledSearchTerm] = useState('');
  const [uncontrolledSortMode, setUncontrolledSortMode] = useState<UsedGearParkingLotSortMode>('newest');
  const [uncontrolledSourceFilter, setUncontrolledSourceFilter] = useState('all');
  const searchTerm = typeof controlledSearchTerm === 'string' ? controlledSearchTerm : uncontrolledSearchTerm;
  const sortMode = controlledSortMode ?? uncontrolledSortMode;
  const sourceFilter = controlledSourceFilter ?? uncontrolledSourceFilter;
  const [expandedGroupIds, setExpandedGroupIds] = useState<ReadonlySet<string>>(() => new Set());
  const toggleGroupExpanded = (groupId: string) => setExpandedGroupIds((current) => {
    const next = new Set(current);
    if (next.has(groupId)) next.delete(groupId); else next.add(groupId);
    return next;
  });

  useEffect(() => {
    let cancelled = false;

    const loadQueue = async () => {
      setLoading(true);
      setError(null);

      try {
        const nextRecords = (await loadParkingLotQueue()).filter((record) => isInStage(record, stage));
        if (!cancelled) {
          setRecords(nextRecords);
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : `Unable to load the ${listName} queue.`);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void loadQueue();

    return () => {
      cancelled = true;
    };
  }, [stage]);

  const filteredRecords = useMemo(() => {
    const normalizedSearch = searchTerm.trim().toLowerCase();
    return records.filter((record) => {
      const workflowSource = displayInventoryValue(record.fields['Workflow Source']);
      if (sourceFilter !== 'all' && workflowSource !== sourceFilter) {
        return false;
      }

      if (!normalizedSearch) {
        return true;
      }

      return recordSearchText(record).includes(normalizedSearch);
    });
  }, [records, searchTerm, sourceFilter]);

  const groupedRecords = useMemo(() => {
    const groups = groupUsedGearWorkflowRecords(filteredRecords);
    const getNewestTimestamp = (group: (typeof groups)[number]) => Math.max(...group.records.map((record) => new Date(record.createdTime).getTime()));
    const getOldestTimestamp = (group: (typeof groups)[number]) => Math.min(...group.records.map((record) => new Date(record.createdTime).getTime()));
    const getEarliestArrival = (group: (typeof groups)[number]) => Math.min(...group.records.map(arrivalTimestamp));
    const getLowestMakeModel = (group: (typeof groups)[number]) => [...group.records]
      .sort((left, right) => makeModelSortValue(left).localeCompare(makeModelSortValue(right)))[0];

    return [...groups].sort((left, right) => {
      if (sortMode === 'newest') {
        return getNewestTimestamp(right) - getNewestTimestamp(left) || left.label.localeCompare(right.label);
      }
      if (sortMode === 'oldest') {
        return getOldestTimestamp(left) - getOldestTimestamp(right) || left.label.localeCompare(right.label);
      }
      if (sortMode === 'arrival-date') {
        return getEarliestArrival(left) - getEarliestArrival(right) || left.label.localeCompare(right.label);
      }
      if (sortMode === 'make-model') {
        const leftRecord = getLowestMakeModel(left);
        const rightRecord = getLowestMakeModel(right);
        return makeModelSortValue(leftRecord).localeCompare(makeModelSortValue(rightRecord)) || left.label.localeCompare(right.label);
      }
      return left.label.localeCompare(right.label);
    });
  }, [filteredRecords, sortMode]);

  const matrixGroups = useMemo<IntakeItemsMatrixGroup<ListingRecord>[]>(() => groupedRecords.map((group) => ({
    id: group.id,
    label: group.label,
    description: group.description,
    items: group.records,
  })), [groupedRecords]);
  const [page, setPage] = useState(1);
  useEffect(() => { setPage(1); }, [matrixGroups]);
  const totalGroupPages = Math.ceil(matrixGroups.length / 30);
  const pagedGroups = matrixGroups.slice((page - 1) * 30, page * 30);
  const pagedGroupRecordCount = pagedGroups.reduce((sum, g) => sum + g.items.length, 0);

  const refreshQueue = async () => {
    setRefreshing(true);
    setError(null);

    try {
      setRecords((await loadParkingLotQueue()).filter((record) => isInStage(record, stage)));
    } catch (refreshError) {
      setError(refreshError instanceof Error ? refreshError.message : `Unable to refresh the ${listName} queue.`);
    } finally {
      setRefreshing(false);
    }
  };

  const handleSearchTermChange = (value: string) => {
    if (typeof controlledSearchTerm !== 'string') {
      setUncontrolledSearchTerm(value);
    }

    onSearchTermChange?.(value);
  };

  const handleSortModeChange = (value: UsedGearParkingLotSortMode) => {
    if (!controlledSortMode) {
      setUncontrolledSortMode(value);
    }

    onSortModeChange?.(value);
  };

  const handleSourceFilterChange = (value: string) => {
    if (!controlledSourceFilter) {
      setUncontrolledSourceFilter(value);
    }

    onSourceFilterChange?.(value);
  };

  return (
    <AppPageSectionSurface id="used-gear-parking-lot" flat className="space-y-5">
      <div className="flex flex-col gap-4 empty:hidden">
        {showSectionIntro ? (
          <AppSectionTitle title={listName} />
        ) : null}
        {!(loading && records.length === 0) ? (
        <QueueSearchToolbar
          searchAriaLabel={`Search ${listName}`}
          searchPlaceholder="Search by SKU, make, model, seller, source, or status"
          searchValue={searchTerm}
          onSearchChange={handleSearchTermChange}
          refreshLabel={`Refresh ${listName} queue`}
          refreshLoadingLabel={`Refreshing ${listName} queue`}
          refreshing={refreshing}
          onRefresh={() => {
            void refreshQueue();
          }}
          compactFilters
          filters={[
            {
              ariaLabel: `Filter ${listName} by source`,
              value: sourceFilter,
              onChange: handleSourceFilterChange,
              options: [
                { value: 'all', label: 'All Sources' },
                { value: 'JotForm', label: 'Quote Request' },
                { value: 'Manual Entry', label: 'Manual Entry' },
              ],
            },
          ]}
        />
        ) : null}
      </div>

      {error ? (
        <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-4 py-3 text-sm text-[var(--chip-warning-ink)]">
          {error}
        </div>
      ) : null}

      {!loading && records.length === 0 ? (
        <EmptySurface title={`${listName} is clear`} message={stage === 'pending-review' ? 'No quote requests are waiting for review.' : 'No used-gear operational rows are currently waiting in the Parking Lot.'}>
          <p className="mt-3 text-sm text-[var(--muted)]">
            {stage === 'pending-review'
              ? 'Rejected quote requests are under the Trash view.'
              : 'Use Create Intake Item for gear bought outside the quote form.'}
          </p>
        </EmptySurface>
      ) : null}

      <div className="space-y-4">
        {loading ? (
          <LoadingSurface message={`Loading ${listName} queue...`} />
        ) : (() => {
          const nextIntakeSortMode: UsedGearParkingLotSortMode = sortMode === 'newest'
            ? 'oldest'
            : sortMode === 'oldest'
              ? 'arrival-date'
              : 'newest';

          const renderOpenSetButton = (group: IntakeItemsMatrixGroup<ListingRecord>) => {
            const sourceGroup = groupedRecords.find((candidate) => candidate.id === group.id);
            if (!onOpenGroupReview || !sourceGroup) return null;

            return (
              <CompactIconActionButton
                label={`Open pickup set ${group.label}`}
                variant="compact-primary"
                icon="edit"
                onClick={() => onOpenGroupReview(sourceGroup)}
              />
            );
          };

          const columns: IntakeItemsMatrixColumn<ListingRecord>[] = [
            {
              key: 'sku',
              label: 'SKU',
              width: '10rem',
              renderCell: (record) => <span className="font-semibold text-[var(--ink)]">{displayInventoryValue(record.fields.SKU)}</span>,
              renderCollapsedCell: (group) => {
                const skus = getParkingLotGroupSkus(group.items);
                return <span className="block truncate font-semibold text-[var(--ink)]" title={skus || undefined}>{displayInventoryValue(skus)}</span>;
              },
            },
            {
              key: 'item',
              label: (
                <SortableColumnLabel
                  label="Item"
                  active={sortMode === 'make-model'}
                  direction={sortMode === 'make-model' ? 'asc' : null}
                  onClick={() => handleSortModeChange(sortMode === 'make-model' ? 'group-label' : 'make-model')}
                  ariaLabel={`Sort ${listName} queue by make and model`}
                />
              ),
              width: 'minmax(0,1.6fr)',
              renderCell: (record) => (
                <div className="min-w-0">
                  <div className="truncate text-sm text-[var(--ink)]">{getParkingLotItemTitle(record)}</div>
                </div>
              ),
              renderCollapsedCell: (group) => <ParkingLotCollapsedItem records={group.items} />,
            },
            {
              key: 'status',
              label: 'Status',
              width: '12rem',
              renderCell: renderStatusChip,
              renderCollapsedCell: (group) => (getSharedGroupValue(group.items, getParkingLotEffectiveStatus) !== null
                ? renderStatusChip(group.items[0])
                : <ParkingLotMixedValue values={group.items.map(getParkingLotStatusLabel)} />),
            },
            {
              key: 'source',
              label: 'Source',
              width: '9rem',
              renderCell: (record) => <WorkflowSourceBadge value={record.fields['Workflow Source']} />,
              renderCollapsedCell: (group) => (getSharedGroupValue(group.items, getSourceValue) !== null
                ? <WorkflowSourceBadge value={group.items[0].fields['Workflow Source']} />
                : <ParkingLotMixedValue values={group.items.map((record) => getWorkflowSourceLabel(record.fields['Workflow Source']))} />),
            },
            {
              key: 'submitted-by',
              label: 'Submitted By',
              width: '10rem',
              renderCell: (record) => renderSubmittedBy(getParkingLotSubmittedBy(record)),
              renderCollapsedCell: (group) => renderSubmittedBy(getParkingLotGroupSubmittedBy(group.items)),
            },
            {
              key: 'intake',
              label: (
                <SortableColumnLabel
                  label="Intake"
                  active={sortMode === 'newest' || sortMode === 'oldest' || sortMode === 'arrival-date'}
                  direction={sortMode === 'oldest' ? 'asc' : sortMode === 'newest' ? 'desc' : null}
                  onClick={() => handleSortModeChange(nextIntakeSortMode)}
                  ariaLabel={`Sort ${listName} queue by intake`}
                />
              ),
              width: '8rem',
              renderCell: renderIntakeDate,
              renderCollapsedCell: (group) => renderIntakeDate(getLatestIntakeRecord(group.items)),
            },
            {
              key: 'actions',
              label: 'Actions',
              width: '4.75rem',
              align: 'center',
              headerClassName: 'border-l border-[var(--line)]/60',
              cellClassName: 'border-l border-[var(--line)]/60',
              renderCell: (record) => (
                <div className="flex min-h-[2.25rem] w-full flex-col items-center justify-center gap-1.5">
                  <CompactIconActionButton
                    label="Open Review"
                    variant="compact-primary"
                    icon="edit"
                    onClick={() => onOpenReviewRecord(record)}
                  />
                </div>
              ),
              renderCollapsedCell: (group) => (
                <div className="flex min-h-[2.25rem] items-center justify-center">{renderOpenSetButton(group)}</div>
              ),
            },
          ];

          return (
            <IntakeItemsMatrix
              groups={pagedGroups}
              columns={stage === 'pending-review' ? columns.filter((column) => !QUOTE_REQUESTS_HIDDEN_COLUMNS.has(column.key)) : columns}
              getItemKey={(record) => record.id}
              groupColumnLabel={(
                <SortableColumnLabel
                  label="Group"
                  active={sortMode === 'group-label'}
                  direction={sortMode === 'group-label' ? 'asc' : null}
                  onClick={() => handleSortModeChange('group-label')}
                  ariaLabel={`Sort ${listName} queue by group`}
                />
              )}
              renderGroupCell={(group) => {
                if (group.items.length === 1) {
                  return <span className="text-xs text-[var(--muted)]">-</span>;
                }

                return (
                  <div className="flex flex-col items-center justify-center gap-1">
                    <ParkingLotBatchToggle
                      label={group.label}
                      count={group.items.length}
                      expanded={expandedGroupIds.has(group.id)}
                      onToggle={() => toggleGroupExpanded(group.id)}
                    />
                    {expandedGroupIds.has(group.id) ? renderOpenSetButton(group) : null}
                  </div>
                );
              }}
              isGroupCollapsed={(group) => group.items.length > 1 && !expandedGroupIds.has(group.id)}
            />
          );
        })()}
        {!loading && totalGroupPages > 1 ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-[var(--muted)]">
              Showing {pagedGroupRecordCount} of {filteredRecords.length}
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
                Page {page} of {totalGroupPages}
              </span>
              <button
                type="button"
                disabled={page >= totalGroupPages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-1.5 text-sm text-[var(--ink)] transition hover:border-[var(--accent)]/45 hover:bg-[var(--line)] disabled:cursor-not-allowed disabled:opacity-40"
              >
                Next →
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </AppPageSectionSurface>
  );
}
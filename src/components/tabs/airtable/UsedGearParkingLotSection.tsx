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
  getParkingLotItemTitle,
  getParkingLotStatusLabel,
  getParkingLotSubmittedBy,
} from '@/components/tabs/airtable/usedGearParkingLotPresentation';
import { displayInventoryValue } from '@/services/inventoryDirectory';
import { groupUsedGearWorkflowRecords, isParkingLotArrivalStageStatus, loadParkingLotQueue, type UsedGearWorkflowGroup } from '@/services/usedGearQueue';
import type { AirtableRecord } from '@/types/airtable';
import { WorkflowSourceBadge } from '@/components/tabs/airtable/WorkflowSourceBadge';
import { getWorkflowSourceLabel } from '@/components/tabs/airtable/workflowSourceLabel';
import { ParkingLotBatchToggle, ParkingLotCollapsedBatch } from '@/components/tabs/airtable/ParkingLotBatchRow';

/** Which intake items a list shows (#30): Quote Requests waiting for review, or accepted gear awaiting delivery. */
export type IntakeQueueStage = 'pending-review' | 'accepted';

export interface UsedGearParkingLotSectionProps {
  currentUserName: string;
  /** Omitted: every Pending Review and accepted item. */
  stage?: IntakeQueueStage;
  onOpenGroupReview?: (group: UsedGearWorkflowGroup) => void;
  onOpenReviewRecord: (record: AirtableRecord) => void;
  showSectionIntro?: boolean;
  searchTerm?: string;
  onSearchTermChange?: (value: string) => void;
  sortMode?: UsedGearParkingLotSortMode;
  onSortModeChange?: (value: UsedGearParkingLotSortMode) => void;
  sourceFilter?: string;
  onSourceFilterChange?: (value: string) => void;
}

export type UsedGearParkingLotSortMode = 'group-label' | 'newest' | 'oldest' | 'arrival-date' | 'make-model';

function recordSearchText(record: AirtableRecord): string {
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

function stringFieldValue(record: AirtableRecord, fieldName: string): string {
  const value = record.fields[fieldName];
  return typeof value === 'string' ? value : '';
}

function arrivalTimestamp(record: AirtableRecord): number {
  const rawValue = stringFieldValue(record, 'Arrival Date');
  const parsed = rawValue ? Date.parse(rawValue) : Number.NaN;
  return Number.isFinite(parsed) ? parsed : Number.POSITIVE_INFINITY;
}

function makeModelSortValue(record: AirtableRecord): string {
  return `${stringFieldValue(record, 'Make')} ${stringFieldValue(record, 'Model')} ${stringFieldValue(record, 'SKU')}`.trim().toLowerCase();
}

const intakeDateFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});

function getRecordIntakeTimestamp(record: AirtableRecord): number {
  const arrivalDate = stringFieldValue(record, 'Arrival Date');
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

function isInStage(record: AirtableRecord, stage: IntakeQueueStage | undefined): boolean {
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
  const [records, setRecords] = useState<AirtableRecord[]>([]);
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

  const matrixGroups = useMemo<IntakeItemsMatrixGroup<AirtableRecord>[]>(() => groupedRecords.map((group) => ({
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

          const columns: IntakeItemsMatrixColumn<AirtableRecord>[] = [
            {
              key: 'sku',
              label: 'SKU',
              width: '10rem',
              renderCell: (record) => <span className="font-semibold text-[var(--ink)]">{displayInventoryValue(record.fields.SKU)}</span>,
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
            },
            {
              key: 'status',
              label: 'Status',
              width: '12rem',
              renderCell: (record) => {
                const rawStatus = getParkingLotEffectiveStatus(record) || 'Unknown';
                const statusLabel = getParkingLotStatusLabel(record) || 'Unknown';
                return <span className={getWorkflowStatusChipClasses(rawStatus)}>{statusLabel}</span>;
              },
            },
            {
              key: 'source',
              label: 'Source',
              width: '9rem',
              renderCell: (record) => <WorkflowSourceBadge value={record.fields['Workflow Source']} />,
            },
            {
              key: 'submitted-by',
              label: 'Submitted By',
              width: '10rem',
              renderCell: (record) => {
                const submittedBy = getParkingLotSubmittedBy(record);
                return submittedBy
                  ? <span className="block truncate text-sm text-[var(--ink)]" title={submittedBy}>{submittedBy}</span>
                  : <span className="text-xs text-[var(--muted)]/60">-</span>;
              },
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
              renderCell: (record) => <span className="text-xs text-[var(--muted)]">{formatIntakeDate(record)}</span>,
            },
            {
              key: 'actions',
              label: 'Item Actions',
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
            },
          ];

          return (
            <IntakeItemsMatrix
              groups={pagedGroups}
              columns={columns}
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
                  <ParkingLotBatchToggle
                    label={group.label}
                    count={group.items.length}
                    expanded={expandedGroupIds.has(group.id)}
                    onToggle={() => toggleGroupExpanded(group.id)}
                  />
                );
              }}
              renderCollapsedGroup={(group) => (group.items.length > 1 && !expandedGroupIds.has(group.id)
                ? (
                  <ParkingLotCollapsedBatch
                    records={group.items}
                    onExpand={() => toggleGroupExpanded(group.id)}
                  />
                )
                : null)}
              groupActionColumnLabel="Batch"
              renderGroupActionCell={(group) => {
                if (group.items.length === 1 || !onOpenGroupReview) {
                  return <span className="text-xs text-[var(--muted)]">-</span>;
                }

                const sourceGroup = groupedRecords.find((candidate) => candidate.id === group.id);
                if (!sourceGroup) {
                  return <span className="text-xs text-[var(--muted)]">-</span>;
                }

                return (
                  <div className="flex items-center justify-center">
                    <CompactIconActionButton
                      label={`Open pickup set ${group.label}`}
                      variant="small-secondary"
                      icon="group"
                      onClick={() => onOpenGroupReview(sourceGroup)}
                    />
                  </div>
                );
              }}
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
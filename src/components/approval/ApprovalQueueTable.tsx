import { useEffect, useState } from 'react';
import { CompactIconActionButton } from '@/components/app/CompactIconActionButton';
import { IntakeItemsMatrix, type IntakeItemsMatrixColumn } from '@/components/app/IntakeItemsMatrix';
import { SortableColumnLabel } from '@/components/app/SortableColumnLabel';
import { displayValue } from '@/stores/approvalStore';
import type { ListingRecord } from '@/types/records';
import { getListingReviewIssues } from '@contracts/listingReview';
import { isReadyForRequiredFields } from '@/components/approval/requiredFieldStatus';

type ApprovalQueueSortMode =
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

interface ApprovalReadinessColumn {
	key: 'shopify' | 'ebay';
	label: string;
	requiredFieldNames: string[];
}

interface ApprovalQueueTableProps {
	records: ListingRecord[];
	approvedFieldName: string;
	requiredFieldNames: string[];
	readinessColumns?: ApprovalReadinessColumn[];
	treatListedWorkflowStatusesAsApproved?: boolean;
	approvedWorkflowStatuses?: string[];
	showLiveChannelStatusForListedRows?: boolean;
	workflowStatusFieldName?: string;
	hideApprovedColumn?: boolean;
	titleFieldName: string;
	conditionFieldName: string;
	formatFieldName: string;
	priceFieldName: string;
	vendorFieldName: string;
	qtyFieldName: string;
	qtyColumnLabel?: string;
	openRecord: (record: ListingRecord) => void;
	onSelectRecord?: (recordId: string) => void;
	onUpdateQty?: (record: ListingRecord, nextQty: string) => Promise<void>;
	sortMode?: ApprovalQueueSortMode;
	onSortModeChange?: (nextMode: ApprovalQueueSortMode) => void;
	hasMoreRecords?: boolean;
	/** Exact row count when the server knows it; avoids the "at least" wording. */
	totalRecords?: number;
	loadingNextPage?: boolean;
	onRequestNextPage?: (nextPage: number, pageSize: number) => Promise<boolean> | boolean;
}

const LISTED_WORKFLOW_STATUSES = new Set(['Listed, Shopify', 'Listed, eBay']);

function getListedChannelStatus(record: ListingRecord): 'shopify' | 'ebay' | null {
	const workflowStatus = displayValue(record.fields['Workflow Status']).trim();
	if (workflowStatus === 'Listed, Shopify') return 'shopify';
	if (workflowStatus === 'Listed, eBay') return 'ebay';
	return null;
}

function isApprovedRecord(record: ListingRecord, approvedFieldName: string, treatListedWorkflowStatusesAsApproved = false): boolean {
	if (treatListedWorkflowStatusesAsApproved) {
		const workflowStatus = displayValue(record.fields['Workflow Status']).trim();
		if (LISTED_WORKFLOW_STATUSES.has(workflowStatus)) {
			return true;
		}
	}

	const raw = record.fields[approvedFieldName];
	return raw === true || String(raw ?? '').toLowerCase() === 'true' || String(raw ?? '').toLowerCase() === 'yes';
}

function isApprovedByWorkflowStatus(record: ListingRecord, approvedWorkflowStatuses: string[]): boolean {
	if (approvedWorkflowStatuses.length === 0) return false;
	const workflowStatus = displayValue(record.fields['Workflow Status']).trim();
	return approvedWorkflowStatuses.includes(workflowStatus);
}

function hasMissingRequiredField(record: ListingRecord, requiredFieldNames: string[]): boolean {
	return !isReadyForRequiredFields(record.fields, requiredFieldNames);
}

function getCell(record: ListingRecord, fieldName: string): string {
	if (!fieldName.trim()) return '';
	return displayValue(record.fields[fieldName]);
}

function getWorkflowStatusCell(record: ListingRecord, fieldName: string): string {
	if (!fieldName.trim()) return '';
	const rawValue = record.fields[fieldName];
	if (rawValue === null || rawValue === undefined || rawValue === '') return '';
	const text = displayValue(rawValue).trim();
	return text === '—' ? '' : text;
}

function workflowStatusClasses(status: string): string {
	if (status === 'Awaiting Pre-Listing Review') {
		return 'border border-[var(--chip-success-border)] bg-[var(--chip-success-bg)] text-[var(--chip-success-ink)]';
	}

	if (LISTED_WORKFLOW_STATUSES.has(status)) {
		return 'border border-[var(--chip-info-border)] bg-[var(--chip-info-bg)] text-[var(--chip-info-ink)]';
	}

	return 'border border-[var(--chip-neutral-border)] bg-[var(--chip-neutral-bg)] text-[var(--chip-neutral-ink)]';
}

function nextSortMode(
	currentMode: ApprovalQueueSortMode | undefined,
	ascMode: ApprovalQueueSortMode,
	descMode: ApprovalQueueSortMode,
): ApprovalQueueSortMode {
	if (currentMode === ascMode) return descMode;
	if (currentMode === descMode) return 'default';
	return ascMode;
}

export function ApprovalQueueTable({
	records,
	approvedFieldName,
	requiredFieldNames,
	readinessColumns = [],
	treatListedWorkflowStatusesAsApproved = false,
	approvedWorkflowStatuses = [],
	showLiveChannelStatusForListedRows = false,
	workflowStatusFieldName = '',
	hideApprovedColumn = false,
	titleFieldName,
	conditionFieldName,
	formatFieldName,
	priceFieldName,
	vendorFieldName,
	qtyFieldName,
	qtyColumnLabel = 'Qty',
	openRecord,
	onUpdateQty,
	sortMode,
	onSortModeChange,
	hasMoreRecords = false,
	totalRecords,
	loadingNextPage = false,
	onRequestNextPage,
}: ApprovalQueueTableProps) {
	const [page, setPage] = useState(1);
	const [requestingNextPage, setRequestingNextPage] = useState(false);
	const [lastSeenFirstRecordId, setLastSeenFirstRecordId] = useState<string | null>(records[0]?.id ?? null);
	const [lastSeenRecordCount, setLastSeenRecordCount] = useState(records.length);
	const [editingQtyRecordId, setEditingQtyRecordId] = useState<string | null>(null);
	const [editingQtyValue, setEditingQtyValue] = useState('');
	const [updatingQtyRecordId, setUpdatingQtyRecordId] = useState<string | null>(null);
	const [qtyUpdateError, setQtyUpdateError] = useState<string | null>(null);
	useEffect(() => {
		const currentFirstRecordId = records[0]?.id ?? null;
		const recordCountIncreased = records.length > lastSeenRecordCount;
		const firstRecordChanged = currentFirstRecordId !== lastSeenFirstRecordId;

		if (firstRecordChanged) {
			setPage(1);
		}

		setLastSeenFirstRecordId(currentFirstRecordId);
		setLastSeenRecordCount(records.length);

		if (!recordCountIncreased && records.length === 0) {
			setPage(1);
		}
	}, [lastSeenFirstRecordId, lastSeenRecordCount, records]);
	useEffect(() => {
		if (!editingQtyRecordId) return;
		if (!records.some((record) => record.id === editingQtyRecordId)) {
			setEditingQtyRecordId(null);
			setEditingQtyValue('');
		}
	}, [editingQtyRecordId, records]);

	const startQtyEdit = (record: ListingRecord) => {
		setQtyUpdateError(null);
		setEditingQtyRecordId(record.id);
		setEditingQtyValue(getCell(record, qtyFieldName));
	};

	const cancelQtyEdit = () => {
		if (updatingQtyRecordId) return;
		setEditingQtyRecordId(null);
		setEditingQtyValue('');
		setQtyUpdateError(null);
	};

	const saveQtyEdit = async (record: ListingRecord) => {
		if (!onUpdateQty) return;

		setQtyUpdateError(null);
		setUpdatingQtyRecordId(record.id);
		try {
			await onUpdateQty(record, editingQtyValue.trim());
			setEditingQtyRecordId(null);
			setEditingQtyValue('');
		} catch (error) {
			setQtyUpdateError(error instanceof Error ? error.message : 'Unable to update quantity.');
		} finally {
			setUpdatingQtyRecordId(null);
		}
	};

	const pageSize = 30;
	const knownTotal = totalRecords !== undefined ? Math.max(totalRecords, records.length) : undefined;
	const totalPages = Math.max(1, Math.ceil((knownTotal ?? records.length) / pageSize));
	useEffect(() => {
		setPage((currentPage) => Math.min(currentPage, totalPages));
	}, [totalPages]);
	const pagedRecords = records.slice((page - 1) * pageSize, page * pageSize);
	const isLoadingNextPage = loadingNextPage || requestingNextPage;
	const canRequestMore = Boolean(onRequestNextPage) && hasMoreRecords;
	const canGoNext = knownTotal !== undefined ? page < totalPages : (page < totalPages || canRequestMore);

	const handleNextPage = async () => {
		if (page * pageSize < records.length) {
			setPage((p) => p + 1);
			return;
		}

		if (!canRequestMore || !onRequestNextPage || isLoadingNextPage) {
			return;
		}

		setRequestingNextPage(true);
		try {
			const shouldAdvance = await onRequestNextPage(page + 1, pageSize);
			if (shouldAdvance) {
				setPage((p) => p + 1);
			}
		} finally {
			setRequestingNextPage(false);
		}
	};

	const titleColumnLabel = onSortModeChange ? (
		<SortableColumnLabel
			label="Title"
			active={sortMode === 'title-asc' || sortMode === 'title-desc'}
			direction={sortMode === 'title-asc' ? 'asc' : sortMode === 'title-desc' ? 'desc' : null}
			onClick={() => onSortModeChange(nextSortMode(sortMode, 'title-asc', 'title-desc'))}
			ariaLabel="Sort listing directory by title"
		/>
	) : 'Title';

	const vendorColumnLabel = onSortModeChange ? (
		<SortableColumnLabel
			label="Vendor"
			active={sortMode === 'vendor-asc' || sortMode === 'vendor-desc'}
			direction={sortMode === 'vendor-asc' ? 'asc' : sortMode === 'vendor-desc' ? 'desc' : null}
			onClick={() => onSortModeChange(nextSortMode(sortMode, 'vendor-asc', 'vendor-desc'))}
			ariaLabel="Sort listing directory by vendor"
		/>
	) : 'Vendor';

	const priceColumnLabel = onSortModeChange ? (
		<SortableColumnLabel
			label="Price"
			active={sortMode === 'price-desc' || sortMode === 'price-asc'}
			direction={sortMode === 'price-asc' ? 'asc' : sortMode === 'price-desc' ? 'desc' : null}
			onClick={() => onSortModeChange(nextSortMode(sortMode, 'price-desc', 'price-asc'))}
			ariaLabel="Sort listing directory by price"
		/>
	) : 'Price';

	const qtyDisplayLabel = typeof qtyColumnLabel === 'string' ? qtyColumnLabel.trim().toLowerCase() : '';
	const skuColumnLabel = onSortModeChange && qtyDisplayLabel === 'sku' ? (
		<SortableColumnLabel
			label="SKU"
			active={sortMode === 'sku-asc' || sortMode === 'sku-desc'}
			direction={sortMode === 'sku-asc' ? 'asc' : sortMode === 'sku-desc' ? 'desc' : null}
			onClick={() => onSortModeChange(nextSortMode(sortMode, 'sku-asc', 'sku-desc'))}
			ariaLabel="Sort listing directory by SKU"
		/>
	) : qtyColumnLabel;

	// A column where every row shows the same label adds no information.
	const hasSingleWorkflowStatus = Boolean(workflowStatusFieldName)
		&& records.length > 0
		&& new Set(records.map((record) => getWorkflowStatusCell(record, workflowStatusFieldName) ?? '')).size === 1;
	const workflowStatusColumnLabel = onSortModeChange ? (
		<SortableColumnLabel
			label="Workflow Status"
			active={sortMode === 'workflow-status-asc' || sortMode === 'workflow-status-desc'}
			direction={sortMode === 'workflow-status-asc' ? 'asc' : sortMode === 'workflow-status-desc' ? 'desc' : null}
			onClick={() => onSortModeChange(nextSortMode(sortMode, 'workflow-status-asc', 'workflow-status-desc'))}
			ariaLabel="Sort listing directory by workflow status"
		/>
	) : 'Workflow Status';

	const columns: IntakeItemsMatrixColumn<ListingRecord>[] = [
		{
			key: 'title',
			label: titleColumnLabel,
			width: 'minmax(0,1.8fr)',
			renderCell: (record) => (
				<div className="min-w-0">
					<div className="truncate font-medium text-[var(--ink)]">{getCell(record, titleFieldName) || '(Untitled)'}</div>
				</div>
			),
		},
		...(
			conditionFieldName
				? [{
					key: 'condition',
					label: 'Condition',
					width: '10rem',
					renderCell: (record: ListingRecord) => <span className="text-[var(--muted)]">{getCell(record, conditionFieldName)}</span>,
				} satisfies IntakeItemsMatrixColumn<ListingRecord>]
				: []
		),
		...(
			formatFieldName
				? [{
					key: 'format',
					label: 'Format',
					width: '9rem',
					renderCell: (record: ListingRecord) => <span className="text-[var(--muted)]">{getCell(record, formatFieldName)}</span>,
				} satisfies IntakeItemsMatrixColumn<ListingRecord>]
				: []
		),
		...(
			priceFieldName
				? [{
					key: 'price',
					label: priceColumnLabel,
					width: '8rem',
					renderCell: (record: ListingRecord) => <span className="text-[var(--muted)]">{getCell(record, priceFieldName)}</span>,
				} satisfies IntakeItemsMatrixColumn<ListingRecord>]
				: []
		),
		...(
			vendorFieldName
				? [{
					key: 'vendor',
					label: vendorColumnLabel,
					width: '10rem',
					renderCell: (record: ListingRecord) => <span className="text-[var(--muted)]">{getCell(record, vendorFieldName)}</span>,
				} satisfies IntakeItemsMatrixColumn<ListingRecord>]
				: []
		),
		...(
			qtyFieldName
				? [{
					key: 'qty',
					label: skuColumnLabel,
					width: '7rem',
					align: 'center',
					renderCell: (record: ListingRecord) => {
						const isEditing = editingQtyRecordId === record.id;
						const isSavingQty = updatingQtyRecordId === record.id;

						if (isEditing && onUpdateQty) {
							return (
								<div className="flex min-w-[8rem] items-center justify-center gap-2">
									<input
										type="number"
										min="0"
										step="1"
										value={editingQtyValue}
										onChange={(event) => setEditingQtyValue(event.target.value)}
										onKeyDown={(event) => {
											if (event.key === 'Enter') {
												event.preventDefault();
												void saveQtyEdit(record);
											}
											if (event.key === 'Escape') {
												event.preventDefault();
												cancelQtyEdit();
											}
										}}
										disabled={isSavingQty}
										className="w-16 rounded-md border border-[var(--line)] bg-[var(--bg)] px-2 py-1 text-center text-sm text-[var(--ink)]"
									/>
									<button
										type="button"
										onClick={() => { void saveQtyEdit(record); }}
										disabled={isSavingQty}
										className="rounded-md border border-emerald-400/35 bg-emerald-500/15 px-2 py-1 text-xs font-semibold text-[var(--chip-success-ink)] disabled:opacity-60"
									>
										{isSavingQty ? '...' : 'Save'}
									</button>
									<button
										type="button"
										onClick={cancelQtyEdit}
										disabled={isSavingQty}
										className="rounded-md border border-[var(--line)] bg-[var(--bg)] px-2 py-1 text-xs font-semibold text-[var(--muted)] disabled:opacity-60"
									>
										Cancel
									</button>
								</div>
							);
						}

						return (
							<div className={`flex items-center gap-2 ${qtyDisplayLabel === 'sku' ? 'justify-start' : 'min-w-[7rem] justify-center'}`}>
								<span className={qtyDisplayLabel === 'sku' ? 'font-semibold text-[var(--ink)]' : 'text-[var(--muted)]'}>{getCell(record, qtyFieldName)}</span>
								{onUpdateQty ? (
									<button
										type="button"
										onClick={() => startQtyEdit(record)}
										className="rounded-md border border-[var(--line)] bg-[var(--bg)] px-2 py-1 text-[11px] font-semibold text-[var(--muted)] hover:text-[var(--ink)]"
									>
										Edit
									</button>
								) : null}
							</div>
						);
					},
				} satisfies IntakeItemsMatrixColumn<ListingRecord>]
				: []
		),
		...readinessColumns.map((column) => ({
			key: column.key,
			label: onSortModeChange && (column.key === 'shopify' || column.key === 'ebay')
				? (
					<SortableColumnLabel
						label={column.label}
						active={
							(column.key === 'shopify' && (sortMode === 'shopify-ready-asc' || sortMode === 'shopify-ready-desc'))
							|| (column.key === 'ebay' && (sortMode === 'ebay-ready-asc' || sortMode === 'ebay-ready-desc'))
						}
						direction={
							column.key === 'shopify'
								? (sortMode === 'shopify-ready-asc' ? 'asc' : sortMode === 'shopify-ready-desc' ? 'desc' : null)
								: (sortMode === 'ebay-ready-asc' ? 'asc' : sortMode === 'ebay-ready-desc' ? 'desc' : null)
						}
						onClick={() => onSortModeChange(
							column.key === 'shopify'
								? nextSortMode(sortMode, 'shopify-ready-asc', 'shopify-ready-desc')
								: nextSortMode(sortMode, 'ebay-ready-asc', 'ebay-ready-desc'),
						)}
						ariaLabel={`Sort listing directory by ${column.label}`}
					/>
				)
				: column.label,
			width: '11rem',
			renderCell: (record: ListingRecord) => {
				const listedChannelStatus = showLiveChannelStatusForListedRows ? getListedChannelStatus(record) : null;
				if (listedChannelStatus) {
					const isLiveChannel = listedChannelStatus === column.key;
					return (
						<span
							className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${
								isLiveChannel
									? 'border border-emerald-400/35 bg-emerald-500/20 text-[var(--chip-success-ink)]'
									: 'border border-slate-400/25 bg-slate-500/10 text-[var(--muted)]'
							}`}
						>
							{isLiveChannel ? 'Live' : 'Not Live'}
						</span>
					);
				}

				const hasRequiredFields = isReadyForRequiredFields(record.fields, column.requiredFieldNames);
				const reviewIssues = getListingReviewIssues({ target: column.key, fields: record.fields, recordId: record.id });
				const ready = hasRequiredFields && reviewIssues.length === 0;
				return (
					<span
						title={reviewIssues.length > 0 ? reviewIssues.join('; ') : undefined}
						className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${
							ready
								? 'border border-[var(--chip-success-border)] bg-[var(--chip-success-bg)] text-[var(--chip-success-ink)]'
								: 'border border-[var(--chip-danger-border)] bg-[var(--chip-danger-bg)] text-[var(--chip-danger-ink)]'
						}`}
					>
						{ready ? 'Ready' : hasRequiredFields ? 'Needs Review' : 'Needs Fields'}
					</span>
				);
			},
		} satisfies IntakeItemsMatrixColumn<ListingRecord>)),
		...(
			workflowStatusFieldName && !hasSingleWorkflowStatus
				? [{
					key: 'workflow-status',
					label: workflowStatusColumnLabel,
					width: '14rem',
					renderCell: (record: ListingRecord) => {
						const status = getWorkflowStatusCell(record, workflowStatusFieldName);
						return status
							? <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${workflowStatusClasses(status)}`}>{status}</span>
							: <span className="inline-flex rounded-full border border-[var(--chip-neutral-border)] bg-[var(--chip-neutral-bg)] px-2 py-0.5 text-xs font-semibold text-[var(--chip-neutral-ink)]">Not Set</span>;
					},
				} satisfies IntakeItemsMatrixColumn<ListingRecord>]
				: []
		),
		...(
			hideApprovedColumn
				? []
				: [{
					key: 'approved',
					label: 'Approved',
					width: '11rem',
					renderCell: (record: ListingRecord) => {
						const approved = approvedWorkflowStatuses.length > 0
							? isApprovedByWorkflowStatus(record, approvedWorkflowStatuses)
							: isApprovedRecord(record, approvedFieldName, treatListedWorkflowStatusesAsApproved);
						const missingRequired = hasMissingRequiredField(record, requiredFieldNames);

						return (
							<span
								className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${
									approved
										? 'border border-emerald-400/35 bg-emerald-500/20 text-[var(--chip-success-ink)]'
										: missingRequired
											? 'border border-rose-400/35 bg-rose-500/20 text-[var(--chip-danger-ink)]'
											: 'border border-amber-400/35 bg-amber-500/20 text-[var(--chip-warning-ink)]'
								}`}
							>
								{approved ? 'Approved' : missingRequired ? 'Needs Fields' : 'Pending'}
							</span>
						);
					},
				} satisfies IntakeItemsMatrixColumn<ListingRecord>]
		),
		{
			key: 'actions',
			label: 'Actions',
			width: '10rem',
			align: 'center',
			headerClassName: 'border-l border-[var(--line)]/60',
			cellClassName: 'border-l border-[var(--line)]/60',
			renderCell: (record) => (
				<div className="flex min-h-[2.25rem] items-center justify-center gap-1.5">
					<CompactIconActionButton
						label="View Listing"
						variant="small-secondary"
						icon="edit"
						onClick={() => openRecord(record)}
					/>
				</div>
			),
		},
	];

	// SKU leads the row on every other directory.
	const skuColumn = qtyDisplayLabel === 'sku' ? columns.find((column) => column.key === 'qty') : undefined;
	const orderedColumns = skuColumn
		? [{ ...skuColumn, align: undefined, width: '8rem' }, ...columns.filter((column) => column !== skuColumn)]
		: columns;

	return (
		<>
			{qtyUpdateError ? (
				<div className="mb-3 rounded-lg border border-rose-400/35 bg-rose-500/10 px-3 py-2 text-sm text-[var(--chip-danger-ink)]">
					{qtyUpdateError}
				</div>
			) : null}
			<IntakeItemsMatrix
				items={pagedRecords}
				columns={orderedColumns}
				getItemKey={(record) => record.id}
			/>
			{(records.length > 0 || (knownTotal ?? 0) > 0) && (totalPages > 1 || canRequestMore) ? (
				<div className="mt-4 flex flex-wrap items-center justify-between gap-3">
					<p className="text-sm text-[var(--muted)]">
						Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, knownTotal ?? records.length)} of {knownTotal ?? (hasMoreRecords ? `at least ${records.length}` : records.length)}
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
							Page {page} of {knownTotal === undefined && hasMoreRecords ? `${totalPages}+` : totalPages}
						</span>
						<button
							type="button"
							disabled={!canGoNext || isLoadingNextPage}
							onClick={() => { void handleNextPage(); }}
							className="rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-1.5 text-sm text-[var(--ink)] transition hover:border-[var(--accent)]/45 hover:bg-[var(--line)] disabled:cursor-not-allowed disabled:opacity-40"
						>
							{isLoadingNextPage ? 'Loading...' : 'Next →'}
						</button>
					</div>
				</div>
			) : null}
		</>
	);
}

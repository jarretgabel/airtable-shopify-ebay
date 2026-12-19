import { useEffect, useRef } from 'react';
import { PrimaryActionButton } from '@/components/app/PrimaryActionButton';
import { SecondaryActionButton } from '@/components/app/SecondaryActionButton';
import { LoadingSurface } from '@/components/app/StateSurfaces';
import { getWorkflowStatusChipClasses } from '@/components/app/workflowStatusChips';
import type { InventoryDraftValue } from '@/components/tabs/airtable/inventoryDirectoryTypes';
import { WorkflowHubGridCell } from '@/components/tabs/airtable/WorkflowHubGridCell';
import { useGridCellKeyboard } from '@/hooks/useGridCellKeyboard';
import {
  displayInventoryValue,
  getInventoryDirectoryItemLabel,
  getInventoryDirectorySku,
  getInventoryDirectoryStatus,
} from '@/services/inventoryDirectory';
import { getWorkflowHubGridOriginalValues, type WorkflowHubGridColumn, type WorkflowHubGridDrafts } from '@/services/workflowHubGrid';
import type { GridCellPosition } from '@/services/workflowHubGridInput';
import type { AirtableRecord } from '@/types/airtable';

interface WorkflowHubGridSectionProps {
  records: AirtableRecord[];
  columns: WorkflowHubGridColumn[];
  loading: boolean;
  metadataError: string | null;
  drafts: WorkflowHubGridDrafts;
  rowErrors: Record<string, string>;
  saving: boolean;
  pasteMessage: string | null;
  selectedIds: ReadonlySet<string>;
  onRowsSelected: (recordIds: string[], selected: boolean) => void;
  onCellChange: (record: AirtableRecord, fieldName: string, value: InventoryDraftValue) => void;
  onPasteBlock: (start: GridCellPosition, text: string, pageRecords: AirtableRecord[]) => void;
}

const HEAD_CLASS = 'whitespace-nowrap border-b border-[var(--line)] px-2 py-2 text-left text-xs font-semibold text-[var(--muted)]';
const CELL_CLASS = 'border-b border-[var(--line)] px-2 py-1.5 align-top';
const CHECKBOX_CLASS = 'mr-2 h-4 w-4 align-middle accent-[var(--accent)]';

function PageSelectCheckbox({ checked, partly, onChange }: { checked: boolean; partly: boolean; onChange: (checked: boolean) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = partly;
  }, [partly]);
  return <input ref={ref} type="checkbox" aria-label="Select all rows on this page" checked={checked} onChange={(event) => onChange(event.target.checked)} className={CHECKBOX_CLASS} />;
}

/** Spreadsheet view of one page of Workflow Hub rows (#31): SKU, item and status read-only, the rest editable. */
export function WorkflowHubGridSection({
  records, columns, loading, metadataError, drafts, rowErrors, saving, pasteMessage, selectedIds, onRowsSelected, onCellChange, onPasteBlock,
}: WorkflowHubGridSectionProps) {
  const keyboard = useGridCellKeyboard({
    rowCount: records.length,
    colCount: columns.length,
    onPasteBlock: (start, text) => onPasteBlock(start, text, records),
  });

  if (metadataError) {
    return <p className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-4 py-3 text-sm text-[var(--chip-warning-ink)]">{metadataError}</p>;
  }
  if (loading) return <LoadingSurface message="Loading grid fields..." />;

  const pageIds = records.map((record) => record.id);
  const selectedOnPage = pageIds.filter((id) => selectedIds.has(id)).length;

  return (
    <>
    <p className="mb-2 text-xs text-[var(--muted)]" aria-live="polite">
      {pasteMessage ?? 'Arrow keys and Enter move between cells. Paste a block copied from Excel or Sheets to fill several cells at once.'}
    </p>
    {/* Key and paste events bubble up from the cell inputs; the inputs themselves stay the focus targets. */}
    <div ref={keyboard.containerRef} onKeyDown={keyboard.onKeyDown} onPaste={keyboard.onPaste} className="overflow-x-auto rounded-2xl border border-[var(--line)]">
      <table className="w-full min-w-max border-collapse text-sm">
        <thead className="bg-[var(--bg)]">
          <tr>
            <th scope="col" className={`${HEAD_CLASS} sticky left-0 z-10 bg-[var(--bg)]`}>
              <PageSelectCheckbox
                checked={pageIds.length > 0 && selectedOnPage === pageIds.length}
                partly={selectedOnPage > 0 && selectedOnPage < pageIds.length}
                onChange={(checked) => onRowsSelected(pageIds, checked)}
              />
              SKU
            </th>
            <th scope="col" className={HEAD_CLASS}>Item</th>
            <th scope="col" className={HEAD_CLASS}>Status</th>
            {columns.map((column) => <th key={column.field.name} scope="col" className={HEAD_CLASS}>{column.field.name}</th>)}
          </tr>
        </thead>
        <tbody>
          {records.map((record, rowIndex) => {
            const sku = displayInventoryValue(getInventoryDirectorySku(record.fields));
            // Pending Review rows often have no SKU yet; name the cell by the item instead.
            const rowName = getInventoryDirectorySku(record.fields) || getInventoryDirectoryItemLabel(record.fields) || 'this row';
            const status = displayInventoryValue(getInventoryDirectoryStatus(record.fields)) || 'Unknown';
            const original = getWorkflowHubGridOriginalValues(record, columns);
            const rowDrafts = drafts[record.id] ?? {};
            const rowError = rowErrors[record.id];
            return (
              <tr key={record.id} className={rowError ? 'bg-[var(--error-bg)]' : undefined}>
                <th scope="row" className={`${CELL_CLASS} sticky left-0 z-10 bg-[var(--panel)] text-left font-medium whitespace-nowrap text-[var(--ink)]`}>
                  <input
                    type="checkbox"
                    aria-label={`Select ${rowName}`}
                    checked={selectedIds.has(record.id)}
                    onChange={(event) => onRowsSelected([record.id], event.target.checked)}
                    className={CHECKBOX_CLASS}
                  />
                  {sku}
                  {rowError ? <p role="alert" className="mt-1 max-w-[12rem] text-xs font-normal whitespace-normal text-[var(--error-text)]">{rowError}</p> : null}
                </th>
                <td className={`${CELL_CLASS} max-w-[16rem] truncate text-[var(--ink)]`} title={getInventoryDirectoryItemLabel(record.fields)}>
                  {displayInventoryValue(getInventoryDirectoryItemLabel(record.fields))}
                </td>
                <td className={CELL_CLASS}><span className={getWorkflowStatusChipClasses(status)}>{status}</span></td>
                {columns.map((column, colIndex) => {
                  const name = column.field.name;
                  const dirty = name in rowDrafts;
                  return (
                    <td key={name} className={`${CELL_CLASS} ${column.kind === 'text' ? 'min-w-[10rem]' : 'min-w-[7rem]'}`}>
                      <WorkflowHubGridCell
                        column={column}
                        value={dirty ? rowDrafts[name] : original[name]}
                        originalValue={original[name]}
                        dirty={dirty}
                        disabled={saving}
                        ariaLabel={`${name} for ${rowName}`}
                        row={rowIndex}
                        col={colIndex}
                        onChange={(value) => onCellChange(record, name, value)}
                      />
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
    </>
  );
}

interface WorkflowHubGridSaveBarProps {
  dirtyCellCount: number;
  dirtyRowCount: number;
  saving: boolean;
  saveMessage: string | null;
  onSave: () => void;
  onDiscard: () => void;
}

export function WorkflowHubGridSaveBar({ dirtyCellCount, dirtyRowCount, saving, saveMessage, onSave, onDiscard }: WorkflowHubGridSaveBarProps) {
  if (dirtyCellCount === 0 && !saveMessage) return null;
  return (
    <div className="sticky top-2 z-20 mb-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-[var(--panel)] px-4 py-3 shadow-sm">
      <p className="m-0 text-sm text-[var(--ink)]" aria-live="polite">
        {dirtyCellCount > 0
          ? `${dirtyCellCount} changed ${dirtyCellCount === 1 ? 'cell' : 'cells'} in ${dirtyRowCount} ${dirtyRowCount === 1 ? 'row' : 'rows'}`
          : saveMessage}
      </p>
      {dirtyCellCount > 0 ? (
        <div className="flex gap-2">
          <SecondaryActionButton type="button" onClick={onDiscard} disabled={saving}>Discard</SecondaryActionButton>
          <PrimaryActionButton type="button" onClick={onSave} disabled={saving}>{saving ? 'Saving…' : 'Save all'}</PrimaryActionButton>
        </div>
      ) : null}
    </div>
  );
}

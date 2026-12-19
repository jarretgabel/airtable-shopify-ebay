import { useCallback, useEffect, useMemo, useState } from 'react';
import type { InventoryDraftValue, InventoryFieldMetadata } from '@/components/tabs/airtable/inventoryDirectoryTypes';
import { useItemFieldVisibility } from '@/hooks/useItemFieldVisibility';
import { useAuthStore } from '@/stores/auth/authStore';
import { WORKFLOW_HUB_GRID_CONFIG, type WorkflowGridConfig } from '@/services/workflowGridConfig';
import { loadWorkflowHubGridColumnNames, saveWorkflowHubGridColumnNames } from '@/services/workflowHubGridColumnPreference';
import { getInventoryDirectoryItemLabel, getInventoryDirectorySku, loadInventoryFieldMetadata } from '@/services/inventoryDirectory';
import {
  countWorkflowHubGridDirtyCells,
  fillWorkflowHubGridColumn,
  getWorkflowHubGridColumns,
  getWorkflowHubGridOriginalValues,
  pickVisibleWorkflowHubGridColumns,
  saveWorkflowHubGridDrafts,
  setWorkflowHubGridCell,
  type WorkflowHubGridColumn,
  type WorkflowHubGridDrafts,
} from '@/services/workflowHubGrid';
import { parseClipboardGrid, planGridPaste, type GridCellPosition, type GridPastePlan } from '@/services/workflowHubGridInput';
import type { AirtableRecord } from '@/types/airtable';

function describePaste(plan: GridPastePlan<AirtableRecord>): string {
  const parts = [`Pasted ${plan.cells.length} ${plan.cells.length === 1 ? 'cell' : 'cells'}.`];
  if (plan.rejected.length > 0) {
    const examples = plan.rejected.slice(0, 3).map((cell) => `${cell.fieldName} "${cell.raw}" (${getInventoryDirectorySku(cell.row.fields) || getInventoryDirectoryItemLabel(cell.row.fields) || 'no SKU'})`);
    parts.push(`Skipped ${plan.rejected.length} that didn't fit: ${examples.join(', ')}${plan.rejected.length > 3 ? ', …' : ''}.`);
  }
  if (plan.clipped > 0) parts.push(`${plan.clipped} fell past the edge of this page.`);
  return parts.join(' ');
}

/** Grid edit state (#31, #46): field metadata, sparse cell drafts, save all with per-row errors. `config` picks the page's fields. */
export function useWorkflowHubGrid(
  enabled: boolean,
  onRecordsSaved: (records: AirtableRecord[]) => void,
  config: WorkflowGridConfig = WORKFLOW_HUB_GRID_CONFIG,
) {
  const { fieldNames, defaultFieldNames, columnPreferenceKey } = config;
  const canViewField = useItemFieldVisibility();
  const [metadata, setMetadata] = useState<InventoryFieldMetadata[] | null>(null);
  const [metadataError, setMetadataError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<WorkflowHubGridDrafts>({});
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [pasteMessage, setPasteMessage] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(() => new Set());
  const userId = useAuthStore((state) => state.currentUserId);
  const [chosenColumnNames, setChosenColumnNames] = useState<string[] | null>(() => loadWorkflowHubGridColumnNames(userId, columnPreferenceKey));
  useEffect(() => {
    setChosenColumnNames(loadWorkflowHubGridColumnNames(userId, columnPreferenceKey));
  }, [userId, columnPreferenceKey]);

  useEffect(() => {
    if (!enabled || metadata) return;
    let cancelled = false;
    loadInventoryFieldMetadata('used-gear-workflow')
      .then((fields) => { if (!cancelled) setMetadata(fields); })
      .catch((error: unknown) => {
        if (!cancelled) setMetadataError(error instanceof Error ? error.message : 'Unable to load the grid fields.');
      });
    return () => { cancelled = true; };
  }, [enabled, metadata]);

  // Every column the user may see; drafts and saves use these, so a hidden column never drops an edit.
  const allColumns = useMemo(() => getWorkflowHubGridColumns(metadata ?? [], canViewField, fieldNames), [metadata, canViewField, fieldNames]);
  const columns = useMemo(() => pickVisibleWorkflowHubGridColumns(allColumns, chosenColumnNames, defaultFieldNames), [allColumns, chosenColumnNames, defaultFieldNames]);

  /** Picks the visible columns (null goes back to the defaults) and remembers them in this browser. */
  const chooseColumns = useCallback((names: string[] | null) => {
    setChosenColumnNames(names);
    saveWorkflowHubGridColumnNames(userId, names, columnPreferenceKey);
  }, [userId, columnPreferenceKey]);
  const dirtyCellCount = countWorkflowHubGridDirtyCells(drafts);

  const setCell = useCallback((record: AirtableRecord, fieldName: string, value: InventoryDraftValue) => {
    const original = getWorkflowHubGridOriginalValues(record, allColumns)[fieldName];
    setDrafts((current) => setWorkflowHubGridCell(current, record.id, fieldName, value, original));
    setSaveMessage(null);
  }, [allColumns]);

  /** Spreads a block copied from Excel or Sheets over the page, starting at the focused cell. */
  const paste = useCallback((start: GridCellPosition, text: string, pageRecords: AirtableRecord[]) => {
    const plan = planGridPaste(start, parseClipboardGrid(text), pageRecords, columns);
    setDrafts((current) => plan.cells.reduce(
      (next, cell) => setWorkflowHubGridCell(next, cell.row.id, cell.fieldName, cell.value, getWorkflowHubGridOriginalValues(cell.row, allColumns)[cell.fieldName]),
      current,
    ));
    setSaveMessage(null);
    setPasteMessage(describePaste(plan));
  }, [allColumns, columns]);

  /** Checks or unchecks rows for fill-down; selection is kept by record id across pages and filters. */
  const setRowsSelected = useCallback((recordIds: string[], selected: boolean) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      recordIds.forEach((id) => (selected ? next.add(id) : next.delete(id)));
      return next;
    });
  }, []);

  /** Fills one column on the selected rows among `visibleRecords` (rows hidden by the filters are left alone). */
  const fill = useCallback((column: WorkflowHubGridColumn, value: InventoryDraftValue, visibleRecords: AirtableRecord[]) => {
    const targets = visibleRecords.filter((record) => selectedIds.has(record.id));
    setDrafts((current) => fillWorkflowHubGridColumn(current, targets, column, value, allColumns));
    setSaveMessage(null);
    setPasteMessage(`Set ${column.field.name} on ${targets.length} ${targets.length === 1 ? 'row' : 'rows'}.`);
  }, [allColumns, selectedIds]);

  const discard = useCallback(() => {
    setDrafts({});
    setRowErrors({});
    setSaveMessage(null);
    setPasteMessage(null);
  }, []);

  const saveAll = useCallback(async () => {
    setSaving(true);
    setSaveMessage(null);
    setPasteMessage(null);
    try {
      const { saved, failed } = await saveWorkflowHubGridDrafts(drafts, allColumns);
      const savedIds = new Set(saved.map((record) => record.id));
      setDrafts((current) => Object.fromEntries(Object.entries(current).filter(([recordId]) => !savedIds.has(recordId))));
      setRowErrors(Object.fromEntries(failed.map((failure) => [failure.recordId, failure.message])));
      if (saved.length > 0) onRecordsSaved(saved);
      setSaveMessage(failed.length > 0
        ? `Saved ${saved.length} ${saved.length === 1 ? 'row' : 'rows'}; ${failed.length} failed. Fix the marked rows and save again.`
        : `Saved ${saved.length} ${saved.length === 1 ? 'row' : 'rows'}.`);
    } finally {
      setSaving(false);
    }
  }, [allColumns, drafts, onRecordsSaved]);

  return {
    columns,
    allColumns,
    chosenColumnNames,
    chooseColumns,
    loading: enabled && !metadata && !metadataError,
    metadataError,
    drafts,
    rowErrors,
    dirtyCellCount,
    saving,
    saveMessage,
    pasteMessage,
    setCell,
    paste,
    selectedIds,
    setRowsSelected,
    fill,
    discard,
    saveAll,
  };
}

export type WorkflowGrid = ReturnType<typeof useWorkflowHubGrid>;

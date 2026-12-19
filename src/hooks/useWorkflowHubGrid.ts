import { useCallback, useEffect, useMemo, useState } from 'react';
import type { InventoryDraftValue, InventoryFieldMetadata } from '@/components/tabs/airtable/inventoryDirectoryTypes';
import { useItemFieldVisibility } from '@/hooks/useItemFieldVisibility';
import { loadInventoryFieldMetadata } from '@/services/inventoryDirectory';
import {
  countWorkflowHubGridDirtyCells,
  getWorkflowHubGridColumns,
  getWorkflowHubGridOriginalValues,
  saveWorkflowHubGridDrafts,
  setWorkflowHubGridCell,
  type WorkflowHubGridDrafts,
} from '@/services/workflowHubGrid';
import type { AirtableRecord } from '@/types/airtable';

/** Grid edit state for Workflow Hub (#31): field metadata, sparse cell drafts, save all with per-row errors. */
export function useWorkflowHubGrid(enabled: boolean, onRecordsSaved: (records: AirtableRecord[]) => void) {
  const canViewField = useItemFieldVisibility();
  const [metadata, setMetadata] = useState<InventoryFieldMetadata[] | null>(null);
  const [metadataError, setMetadataError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<WorkflowHubGridDrafts>({});
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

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

  const columns = useMemo(() => getWorkflowHubGridColumns(metadata ?? [], canViewField), [metadata, canViewField]);
  const dirtyCellCount = countWorkflowHubGridDirtyCells(drafts);

  const setCell = useCallback((record: AirtableRecord, fieldName: string, value: InventoryDraftValue) => {
    const original = getWorkflowHubGridOriginalValues(record, columns)[fieldName];
    setDrafts((current) => setWorkflowHubGridCell(current, record.id, fieldName, value, original));
    setSaveMessage(null);
  }, [columns]);

  const discard = useCallback(() => {
    setDrafts({});
    setRowErrors({});
    setSaveMessage(null);
  }, []);

  const saveAll = useCallback(async () => {
    setSaving(true);
    setSaveMessage(null);
    try {
      const { saved, failed } = await saveWorkflowHubGridDrafts(drafts, columns);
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
  }, [columns, drafts, onRecordsSaved]);

  return {
    columns,
    loading: enabled && !metadata && !metadataError,
    metadataError,
    drafts,
    rowErrors,
    dirtyCellCount,
    saving,
    saveMessage,
    setCell,
    discard,
    saveAll,
  };
}

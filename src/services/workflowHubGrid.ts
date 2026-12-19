import type { InventoryDraftValue, InventoryFieldMetadata } from '@/components/tabs/airtable/inventoryDirectoryTypes';
import { updateConfiguredRecord } from '@/services/app-api/airtable';
import {
  buildInventoryDraftValues,
  buildInventoryWritePayload,
  inventoryDraftValuesEqual,
  inventoryFieldSupportsNumericInput,
  inventoryFieldUsesSingleSelectUi,
} from '@/services/inventoryDirectory';
import { enrichUsedGearWorkflowRecord } from '@/services/usedGearWorkflow';
import type { AirtableRecord } from '@/types/airtable';

/**
 * Fields the Workflow Hub grid can show and edit (#31, #44), in column order; the hub loads all of them.
 * Operations fields only: listing copy, channel IDs, buyer and seller contact details and long notes stay
 * on their forms. Workflow Status stays read-only so status moves keep their confirmation and role rules.
 */
export const WORKFLOW_HUB_GRID_FIELD_NAMES = [
  'Make',
  'Model',
  'Component Type',
  'Condition',
  'Voltage',
  'Storage Location',
  'Cost',
  'Serial Number',
  'Arrival Date',
  'Audiogon Rating',
  'Original Box',
  'Manual',
  'Remote',
  'Power Cable',
  'Tested',
  'Testing Time',
  "Photo'd",
  'Service Time',
  'Shipping Weight',
  'Shipping Dims',
  'Shipping Method',
] as const;

/** Columns shown until the user picks their own. */
export const WORKFLOW_HUB_GRID_DEFAULT_FIELD_NAMES: readonly string[] = [
  'Make',
  'Model',
  'Component Type',
  'Storage Location',
  'Cost',
  'Serial Number',
  'Shipping Weight',
];

export type WorkflowHubGridCellKind = 'text' | 'number' | 'select' | 'date' | 'checkbox';

export interface WorkflowHubGridColumn {
  field: InventoryFieldMetadata;
  kind: WorkflowHubGridCellKind;
}

/** recordId → fieldName → draft value, holding only the cells the user changed. */
export type WorkflowHubGridDrafts = Record<string, Record<string, InventoryDraftValue>>;

export interface WorkflowHubGridSaveResult {
  saved: AirtableRecord[];
  failed: Array<{ recordId: string; message: string }>;
}

const SAVE_CONCURRENCY = 4;

function getCellKind(field: InventoryFieldMetadata): WorkflowHubGridCellKind | null {
  if (field.type === 'checkbox') return 'checkbox';
  if (field.type === 'date') return 'date';
  if (field.type === 'singleSelect') return 'select';
  if (field.type === 'multipleSelects') return inventoryFieldUsesSingleSelectUi(field.name) ? 'select' : null;
  if (field.type === 'duration' || inventoryFieldSupportsNumericInput(field)) return 'number';
  return 'text';
}

/** Editable grid columns the user may see, in grid order; fields missing from the metadata are skipped. */
export function getWorkflowHubGridColumns(
  metadata: InventoryFieldMetadata[],
  canViewField: (fieldName: string) => boolean,
): WorkflowHubGridColumn[] {
  const byName = new Map(metadata.map((field) => [field.name, field]));
  return WORKFLOW_HUB_GRID_FIELD_NAMES.flatMap((name) => {
    const field = byName.get(name);
    if (!field?.editable || !canViewField(name)) return [];
    const kind = getCellKind(field);
    return kind ? [{ field, kind }] : [];
  });
}

export function getWorkflowHubGridOriginalValues(
  record: AirtableRecord,
  columns: WorkflowHubGridColumn[],
): Record<string, InventoryDraftValue> {
  return buildInventoryDraftValues(record, columns.map((column) => column.field));
}

/** Sets one cell's draft, dropping it again when it matches the saved value. */
export function setWorkflowHubGridCell(
  drafts: WorkflowHubGridDrafts,
  recordId: string,
  fieldName: string,
  value: InventoryDraftValue,
  originalValue: InventoryDraftValue | undefined,
): WorkflowHubGridDrafts {
  const nextRow = { ...drafts[recordId], [fieldName]: value };
  if (inventoryDraftValuesEqual(value, originalValue)) delete nextRow[fieldName];
  const nextDrafts = { ...drafts, [recordId]: nextRow };
  if (Object.keys(nextRow).length === 0) delete nextDrafts[recordId];
  return nextDrafts;
}

export function countWorkflowHubGridDirtyCells(drafts: WorkflowHubGridDrafts): number {
  return Object.values(drafts).reduce((total, row) => total + Object.keys(row).length, 0);
}

async function saveRow(recordId: string, row: Record<string, InventoryDraftValue>, columns: WorkflowHubGridColumn[]): Promise<AirtableRecord> {
  const payload = buildInventoryWritePayload(Object.keys(row), row, columns.map((column) => column.field));
  const record = await updateConfiguredRecord('used-gear-workflow', recordId, payload, { typecast: true });
  return enrichUsedGearWorkflowRecord(record);
}

/** Saves every changed row, a few at a time; one row failing never stops the others. */
export async function saveWorkflowHubGridDrafts(
  drafts: WorkflowHubGridDrafts,
  columns: WorkflowHubGridColumn[],
  save: typeof saveRow = saveRow,
): Promise<WorkflowHubGridSaveResult> {
  const queue = Object.entries(drafts);
  const result: WorkflowHubGridSaveResult = { saved: [], failed: [] };

  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [recordId, row] = next;
      try {
        result.saved.push(await save(recordId, row, columns));
      } catch (error) {
        result.failed.push({ recordId, message: error instanceof Error ? error.message : 'Save failed.' });
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(SAVE_CONCURRENCY, queue.length) }, worker));
  return result;
}

/** Sets one column to the same value on every given row (fill-down, #44); rows already holding that value drop their draft. */
export function fillWorkflowHubGridColumn(
  drafts: WorkflowHubGridDrafts,
  records: AirtableRecord[],
  column: WorkflowHubGridColumn,
  value: InventoryDraftValue,
  columns: WorkflowHubGridColumn[],
): WorkflowHubGridDrafts {
  return records.reduce(
    (next, record) => setWorkflowHubGridCell(next, record.id, column.field.name, value, getWorkflowHubGridOriginalValues(record, columns)[column.field.name]),
    drafts,
  );
}

/** The columns to show: the user's pick (kept in grid order) or the defaults; unknown names are ignored. */
export function pickVisibleWorkflowHubGridColumns(
  available: WorkflowHubGridColumn[],
  chosenNames: readonly string[] | null,
): WorkflowHubGridColumn[] {
  const chosen = new Set(chosenNames ?? WORKFLOW_HUB_GRID_DEFAULT_FIELD_NAMES);
  return available.filter((column) => chosen.has(column.field.name));
}

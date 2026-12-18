import {
  RESTRICTED_WORKFLOW_STATUSES,
  USED_GEAR_WORKFLOW_STATUSES,
  isUsedGearWorkflowStatus,
  type AssistantStatusChange,
} from '../../../shared/contracts/usedGearWorkflowStatuses.js';
import { getRecordFieldText } from '../../../shared/combinedListingsReadiness.js';
import { getConfiguredRecord } from '../../../store/index.js';
import type { AirtableRecord } from '../../airtable/client.js';
import { isStatusVisible, type AssistantScope } from './scope.js';

export const STATUS_CHANGE_TOOL = {
  name: 'propose_status_change',
  description: 'Prepare (not apply) a Workflow Status change for one existing item. The user must press Move on the card that appears; nothing changes until then. Find the item first (search_items with the SKU, or the record id on the current page).',
  input_schema: {
    type: 'object',
    properties: {
      record_id: { type: 'string', description: 'Item record id (starts with "rec")' },
      status: { type: 'string', enum: [...USED_GEAR_WORKFLOW_STATUSES], description: 'The status to move the item to' },
    },
    required: ['record_id', 'status'],
  },
} as const;

/** Whoever can work items through the app's forms can ask the assistant to change a status, as with the Workflow Status dropdown. */
export function canChangeStatus(scope: AssistantScope): boolean {
  return scope.fullAccess || ['manual-intake', 'testing', 'photos', 'parking-lot'].some((page) => scope.pages.includes(page));
}

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : typeof value === 'number' ? String(value) : '');

export async function proposeStatusChange(
  scope: AssistantScope,
  input: Record<string, unknown>,
): Promise<{ error: string } | AssistantStatusChange> {
  if (!canChangeStatus(scope)) return { error: 'You do not have access to change item statuses.' };
  const recordId = text(input.record_id);
  if (!/^rec[A-Za-z0-9]{10,}$/.test(recordId)) return { error: 'Invalid record id.' };
  const to = input.status;
  if (!isUsedGearWorkflowStatus(to)) return { error: `Unknown status. Use one of: ${USED_GEAR_WORKFLOW_STATUSES.join(', ')}.` };
  if (RESTRICTED_WORKFLOW_STATUSES.has(to) && !scope.fullAccess) {
    return { error: `${to} is set by Shopify, eBay or the sale and shipping steps; this user cannot pick it by hand.` };
  }

  let record: AirtableRecord;
  try {
    record = await getConfiguredRecord('used-gear-workflow', recordId);
  } catch {
    return { error: 'Item not found.' };
  }
  const { fields } = record;
  if (!isStatusVisible(scope, fields['Workflow Status'])) return { error: 'You do not have access to this item.' };

  const from = isUsedGearWorkflowStatus(fields['Workflow Status']) ? fields['Workflow Status'] : null;
  if (from === to) return { error: `The item is already in ${to}.` };
  // SKU and text fields can be stored as plain text or as { text } values.
  const sku = getRecordFieldText(record, ['SKU']);
  const itemTitle = getRecordFieldText(record, ['Item Title'])
    || [getRecordFieldText(record, ['Make']), getRecordFieldText(record, ['Model'])].filter(Boolean).join(' ')
    || recordId;
  return { recordId, itemTitle, ...(sku ? { sku } : {}), from, to };
}

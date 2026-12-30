import { displayInventoryValue } from '@/services/inventoryDirectory';

const WORKFLOW_SOURCE_LABELS: Record<string, string> = {
  // Quote requests from the JotForm. Ones from our own form are stored and shown as 'SB form'.
  JotForm: 'Quote Request',
};

/** How a stored Workflow Source value is shown to staff. */
export function getWorkflowSourceLabel(value: unknown): string {
  const source = displayInventoryValue(value);
  return WORKFLOW_SOURCE_LABELS[source] ?? source;
}

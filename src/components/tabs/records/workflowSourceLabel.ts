import { displayInventoryValue } from '@/services/inventoryDirectory';

const WORKFLOW_SOURCE_LABELS: Record<string, string> = {
  // Stereobuyers.com quote form submissions; the stored Workflow Source value stays 'JotForm'.
  JotForm: 'Quote Request',
};

/** How a stored Workflow Source value is shown to staff. */
export function getWorkflowSourceLabel(value: unknown): string {
  const source = displayInventoryValue(value);
  return WORKFLOW_SOURCE_LABELS[source] ?? source;
}

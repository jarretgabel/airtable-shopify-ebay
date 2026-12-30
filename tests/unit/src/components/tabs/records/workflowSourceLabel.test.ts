import { describe, expect, it } from 'vitest';
import { getWorkflowSourceLabel } from '@/components/tabs/records/workflowSourceLabel';

describe('getWorkflowSourceLabel', () => {
  it('shows JotForm rows as Quote Request', () => {
    expect(getWorkflowSourceLabel('JotForm')).toBe('Quote Request');
  });

  it('keeps other sources as stored', () => {
    expect(getWorkflowSourceLabel('SB form')).toBe('SB form');
    expect(getWorkflowSourceLabel('Manual Entry')).toBe('Manual Entry');
    expect(getWorkflowSourceLabel(undefined)).toBe('N/A');
  });
});

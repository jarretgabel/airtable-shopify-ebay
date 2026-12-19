import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { WorkflowHubGridColumnPicker } from '@/components/tabs/airtable/WorkflowHubGridColumnPicker';
import type { WorkflowHubGridColumn } from '@/services/workflowHubGrid';

const column = (name: string): WorkflowHubGridColumn => ({ field: { id: name, name, type: 'singleLineText', editable: true, choices: [] }, kind: 'text' });
const AVAILABLE = [column('Make'), column('Model'), column('Voltage')];

function renderPicker(visible: WorkflowHubGridColumn[]) {
  const onChange = vi.fn();
  render(<WorkflowHubGridColumnPicker available={AVAILABLE} visible={visible} disabled={false} onChange={onChange} />);
  return onChange;
}

describe('WorkflowHubGridColumnPicker', () => {
  it('adds and removes columns, keeping grid order', () => {
    const onChange = renderPicker([AVAILABLE[2], AVAILABLE[0]]);
    expect(screen.getByText('Columns (2/3)')).toBeTruthy();

    fireEvent.click(screen.getByLabelText('Model'));
    expect(onChange).toHaveBeenLastCalledWith(['Make', 'Model', 'Voltage']);

    fireEvent.click(screen.getByLabelText('Voltage'));
    expect(onChange).toHaveBeenLastCalledWith(['Make']);
  });

  it('never lets the last column be hidden, and resets to the defaults', () => {
    const onChange = renderPicker([AVAILABLE[0]]);
    expect(screen.getByLabelText('Make')).toHaveProperty('disabled', true);

    fireEvent.click(screen.getByText('Reset to default columns'));
    expect(onChange).toHaveBeenCalledWith(null);
  });
});

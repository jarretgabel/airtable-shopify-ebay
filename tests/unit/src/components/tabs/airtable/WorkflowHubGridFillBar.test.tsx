import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { WorkflowHubGridFillBar } from '@/components/tabs/airtable/WorkflowHubGridFillBar';
import type { WorkflowHubGridColumn } from '@/services/workflowHubGrid';

const COLUMNS: WorkflowHubGridColumn[] = [
  { field: { id: 'f1', name: 'Storage Location', type: 'singleLineText', editable: true, choices: [] }, kind: 'text' },
  { field: { id: 'f2', name: 'Component Type', type: 'multipleSelects', editable: true, choices: ['Amplifier', 'Turntable'] }, kind: 'select' },
];

function renderBar(selectedCount: number, hiddenSelectedCount = 0) {
  const onFill = vi.fn();
  const onClearSelection = vi.fn();
  const view = render(
    <WorkflowHubGridFillBar columns={COLUMNS} selectedCount={selectedCount} hiddenSelectedCount={hiddenSelectedCount} disabled={false} onFill={onFill} onClearSelection={onClearSelection} />,
  );
  return { ...view, onFill, onClearSelection };
}

describe('WorkflowHubGridFillBar', () => {
  it('stays hidden with nothing selected', () => {
    const { container } = renderBar(0);
    expect(container.textContent).toBe('');
  });

  it('sets the chosen field to the chosen value on the selected rows', () => {
    const { onFill } = renderBar(3, 2);
    expect(screen.getByText(/2 more hidden by filters/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Field to set'), { target: { value: 'Component Type' } });
    fireEvent.change(screen.getByLabelText('New Component Type'), { target: { value: 'Turntable' } });
    fireEvent.click(screen.getByText('Apply to 3 rows'));

    expect(onFill).toHaveBeenCalledWith(COLUMNS[1], 'Turntable');
  });

  it('clears the selection', () => {
    const { onClearSelection } = renderBar(1);
    fireEvent.click(screen.getByText('Clear selection'));
    expect(onClearSelection).toHaveBeenCalled();
  });
});

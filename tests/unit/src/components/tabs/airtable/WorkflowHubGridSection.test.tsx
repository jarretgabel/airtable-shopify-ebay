import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { WorkflowHubGridSaveBar, WorkflowHubGridSection } from '@/components/tabs/airtable/WorkflowHubGridSection';
import type { WorkflowHubGridColumn } from '@/services/workflowHubGrid';

const COLUMNS: WorkflowHubGridColumn[] = [
  { field: { id: 'f1', name: 'Storage Location', type: 'singleLineText', editable: true, choices: [] }, kind: 'text' },
  { field: { id: 'f2', name: 'Price', type: 'currency', editable: true, choices: [] }, kind: 'number' },
];

const RECORD = { id: 'rec1', createdTime: '2026-01-01', fields: { SKU: 'SKU-1', Make: 'Marantz', Model: '2270', 'Workflow Status': 'Testing', 'Storage Location': 'Bin 2', Price: 900 } };

function renderGrid(overrides: Partial<Parameters<typeof WorkflowHubGridSection>[0]> = {}) {
  const onCellChange = vi.fn();
  render(
    <WorkflowHubGridSection
      records={[RECORD]}
      columns={COLUMNS}
      loading={false}
      metadataError={null}
      drafts={{}}
      rowErrors={{}}
      saving={false}
      onCellChange={onCellChange}
      {...overrides}
    />,
  );
  return onCellChange;
}

describe('WorkflowHubGridSection', () => {
  it('shows saved values in editable cells and keeps status read-only', () => {
    const onCellChange = renderGrid();
    const storage = screen.getByLabelText('Storage Location for SKU-1');
    expect(storage).toHaveProperty('value', 'Bin 2');
    expect(screen.getByText('Testing')).toBeTruthy();
    expect(screen.queryByLabelText(/Workflow Status for/)).toBeNull();

    fireEvent.change(storage, { target: { value: 'Shelf A' } });
    expect(onCellChange).toHaveBeenCalledWith(RECORD, 'Storage Location', 'Shelf A');
  });

  it('shows draft values, reverts on Escape and marks failed rows', () => {
    const onCellChange = renderGrid({ drafts: { rec1: { Price: '950' } }, rowErrors: { rec1: 'Save failed.' } });
    const price = screen.getByLabelText('Price for SKU-1');
    expect(price).toHaveProperty('value', '950');

    fireEvent.keyDown(price, { key: 'Escape' });
    expect(onCellChange).toHaveBeenCalledWith(RECORD, 'Price', '900');
    expect(screen.getByRole('alert').textContent).toBe('Save failed.');
  });

  it('save bar counts changes and calls save and discard', () => {
    const onSave = vi.fn();
    const onDiscard = vi.fn();
    render(<WorkflowHubGridSaveBar dirtyCellCount={3} dirtyRowCount={2} saving={false} saveMessage={null} onSave={onSave} onDiscard={onDiscard} />);
    expect(screen.getByText('3 changed cells in 2 rows')).toBeTruthy();
    fireEvent.click(screen.getByText('Save all'));
    fireEvent.click(screen.getByText('Discard'));
    expect(onSave).toHaveBeenCalled();
    expect(onDiscard).toHaveBeenCalled();
  });
});

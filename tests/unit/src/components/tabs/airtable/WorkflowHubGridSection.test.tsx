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
  const onPasteBlock = vi.fn();
  const onRowsSelected = vi.fn();
  render(
    <WorkflowHubGridSection
      records={[RECORD]}
      columns={COLUMNS}
      loading={false}
      metadataError={null}
      drafts={{}}
      rowErrors={{}}
      saving={false}
      pasteMessage={null}
      selectedIds={new Set<string>()}
      onRowsSelected={onRowsSelected}
      onCellChange={onCellChange}
      onPasteBlock={onPasteBlock}
      {...overrides}
    />,
  );
  return Object.assign(onCellChange, { onPasteBlock, onRowsSelected });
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

  it('moves focus with arrow keys and Enter, and leaves a text field only from its edge', () => {
    const second = { ...RECORD, id: 'rec2', fields: { ...RECORD.fields, SKU: 'SKU-2' } };
    renderGrid({ records: [RECORD, second] });
    const storage1 = screen.getByLabelText('Storage Location for SKU-1') as HTMLInputElement;
    storage1.focus();

    fireEvent.keyDown(storage1, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(screen.getByLabelText('Storage Location for SKU-2'));

    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(storage1);

    storage1.setSelectionRange(1, 1);
    fireEvent.keyDown(storage1, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(storage1);

    storage1.setSelectionRange(storage1.value.length, storage1.value.length);
    fireEvent.keyDown(storage1, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(screen.getByLabelText('Price for SKU-1'));

    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Enter' });
    expect(document.activeElement).toBe(screen.getByLabelText('Price for SKU-2'));
  });

  it('hands a multi-cell paste to the grid and lets a single value paste normally', () => {
    const { onPasteBlock } = renderGrid();
    const storage = screen.getByLabelText('Storage Location for SKU-1');

    fireEvent.paste(storage, { clipboardData: { getData: () => 'Bin 1' } });
    expect(onPasteBlock).not.toHaveBeenCalled();

    fireEvent.paste(storage, { clipboardData: { getData: () => 'Bin 1\t950\nBin 2\t960' } });
    expect(onPasteBlock).toHaveBeenCalledWith({ row: 0, col: 0 }, 'Bin 1\t950\nBin 2\t960', [RECORD]);
  });

  it('selects single rows and the whole page', () => {
    const second = { ...RECORD, id: 'rec2', fields: { ...RECORD.fields, SKU: 'SKU-2' } };
    const { onRowsSelected } = renderGrid({ records: [RECORD, second], selectedIds: new Set(['rec2']) });

    expect(screen.getByLabelText('Select SKU-2')).toHaveProperty('checked', true);
    expect(screen.getByLabelText('Select all rows on this page')).toHaveProperty('indeterminate', true);

    fireEvent.click(screen.getByLabelText('Select SKU-1'));
    expect(onRowsSelected).toHaveBeenCalledWith(['rec1'], true);
    fireEvent.click(screen.getByLabelText('Select all rows on this page'));
    expect(onRowsSelected).toHaveBeenLastCalledWith(['rec1', 'rec2'], true);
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

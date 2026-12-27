import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { InventoryFieldMetadata } from '@/components/tabs/records/inventoryDirectoryTypes';
import { updateConfiguredRecord } from '@/services/app-api/records';
import {
  countWorkflowHubGridDirtyCells,
  fillWorkflowHubGridColumn,
  getWorkflowHubGridColumns,
  getWorkflowHubGridOriginalValues,
  pickVisibleWorkflowHubGridColumns,
  saveWorkflowHubGridDrafts,
  setWorkflowHubGridCell,
} from '@/services/workflowHubGrid';
import { PHOTOGRAPHY_GRID_CONFIG, TESTING_GRID_CONFIG } from '@/services/workflowGridConfig';
import type { ListingRecord } from '@/types/records';

vi.mock('@/services/app-api/records', () => ({
  getConfiguredFieldMetadata: vi.fn(),
  getConfiguredRecord: vi.fn(),
  getConfiguredRecords: vi.fn(),
  updateConfiguredRecord: vi.fn(),
}));

const mockUpdate = vi.mocked(updateConfiguredRecord);

const field = (name: string, type: string, editable = true, choices: string[] = []): InventoryFieldMetadata => ({ id: name, name, type, editable, choices });

const METADATA = [
  field('Workflow Status', 'singleSelect', true, ['Testing']),
  field('Cost', 'currency'),
  field('Make', 'singleLineText'),
  field('Model', 'singleLineText'),
  field('Component Type', 'multipleSelects', true, ['Amplifier', 'Turntable']),
  field('Storage Location', 'singleLineText'),
  field('Price', 'currency'),
  field('Serial Number', 'singleLineText', false),
];

const record = (id: string, fields: Record<string, unknown>): ListingRecord => ({ id, createdTime: '2026-01-01', fields });

describe('workflowHubGrid', () => {
  beforeEach(() => mockUpdate.mockReset());

  it('builds columns in grid order, skipping read-only, hidden and unlisted fields', () => {
    const columns = getWorkflowHubGridColumns(METADATA, (name) => name !== 'Cost');
    expect(columns.map((column) => [column.field.name, column.kind])).toEqual([
      ['Make', 'text'],
      ['Model', 'text'],
      ['Component Type', 'select'],
      ['Storage Location', 'text'],
    ]);
    expect(getWorkflowHubGridColumns(METADATA, () => true).find((column) => column.field.name === 'Cost')?.kind).toBe('number');
  });

  it('keeps only cells that differ from the saved value', () => {
    let drafts = setWorkflowHubGridCell({}, 'rec1', 'Make', 'Marantz', 'McIntosh');
    drafts = setWorkflowHubGridCell(drafts, 'rec1', 'Model', '2270', '');
    expect(countWorkflowHubGridDirtyCells(drafts)).toBe(2);

    drafts = setWorkflowHubGridCell(drafts, 'rec1', 'Make', 'McIntosh', 'McIntosh');
    expect(drafts).toEqual({ rec1: { Model: '2270' } });

    drafts = setWorkflowHubGridCell(drafts, 'rec1', 'Model', '', '');
    expect(drafts).toEqual({});
  });

  it('reads saved values in the same shape the cells edit', () => {
    const columns = getWorkflowHubGridColumns(METADATA, () => true);
    const values = getWorkflowHubGridOriginalValues(record('rec1', { Make: 'Marantz', 'Component Type': ['Amplifier'], Cost: 1200 }), columns);
    expect(values).toMatchObject({ Make: 'Marantz', 'Component Type': 'Amplifier', Cost: '1200', Model: '' });
  });

  it('saves each changed row with typed values and reports failures per row', async () => {
    const columns = getWorkflowHubGridColumns(METADATA, () => true);
    mockUpdate.mockImplementation(async (_source, recordId, fields) => {
      if (recordId === 'rec2') throw new Error('Cost must be a number.');
      return record(recordId, fields);
    });

    const result = await saveWorkflowHubGridDrafts({
      rec1: { Cost: '950', 'Component Type': 'Turntable', 'Storage Location': '  ' },
      rec2: { Cost: 'abc' },
    }, columns);

    expect(mockUpdate).toHaveBeenCalledWith(
      'used-gear-workflow',
      'rec1',
      { Cost: 950, 'Component Type': ['Turntable'], 'Storage Location': null },
      { typecast: true },
    );
    expect(result.saved.map((saved) => saved.id)).toEqual(['rec1']);
    expect(result.failed).toEqual([{ recordId: 'rec2', message: 'Cost must be a number.' }]);
  });

  it('refuses a free-text Shipping Weight without stopping the other rows', async () => {
    const columns = getWorkflowHubGridColumns([...METADATA, field('Shipping Weight', 'singleLineText')], () => true);
    mockUpdate.mockImplementation(async (_source, recordId, fields) => record(recordId, fields));

    const result = await saveWorkflowHubGridDrafts({
      rec1: { 'Shipping Weight': '45 lbs each', Make: 'Linn' },
      rec2: { 'Shipping Weight': '90 lbs' },
      rec3: { 'Shipping Weight': '' },
    }, columns);

    expect(result.failed).toEqual([{ recordId: 'rec1', message: expect.stringContaining('Weight must be one total number in pounds') }]);
    expect(mockUpdate.mock.calls.map((call) => [call[1], call[2]])).toEqual([
      ['rec2', { 'Shipping Weight': '90 lbs' }],
      ['rec3', { 'Shipping Weight': null }],
    ]);
  });

  it('never sends fields outside the grid columns', async () => {
    const columns = getWorkflowHubGridColumns(METADATA, (name) => name !== 'Cost');
    mockUpdate.mockImplementation(async (_source, recordId, fields) => record(recordId, fields));

    await saveWorkflowHubGridDrafts({ rec1: { Make: 'Linn', Cost: '10', Price: '5', 'Workflow Status': 'Testing' } }, columns);

    expect(mockUpdate.mock.calls[0][2]).toEqual({ Make: 'Linn' });
  });

  it('fills one column on the given rows, dropping drafts where the value already matches', () => {
    const columns = getWorkflowHubGridColumns(METADATA, () => true);
    const storage = columns.find((column) => column.field.name === 'Storage Location')!;
    const rows = [record('rec1', { 'Storage Location': 'Bin 1' }), record('rec2', { 'Storage Location': 'Shelf B' })];

    const drafts = fillWorkflowHubGridColumn({ rec2: { Make: 'Linn' } }, rows, storage, 'Shelf B', columns);

    expect(drafts).toEqual({ rec1: { 'Storage Location': 'Shelf B' }, rec2: { Make: 'Linn' } });
  });

  it('shows the default columns until the user picks, then their pick in grid order', () => {
    const available = getWorkflowHubGridColumns(METADATA, () => true);
    const names = (picked: string[] | null) => pickVisibleWorkflowHubGridColumns(available, picked).map((column) => column.field.name);

    expect(names(null)).toEqual(['Make', 'Model', 'Component Type', 'Storage Location', 'Cost']);
    expect(names(['Cost', 'Make', 'Not A Field'])).toEqual(['Make', 'Cost']);
  });

  it('builds a page grid from its own field list and defaults', () => {
    const metadata = [...METADATA, field('Tested', 'date'), field('Testing Time', 'duration'), field('Voltage', 'singleSelect', true, ['120V'])];
    const columns = getWorkflowHubGridColumns(metadata, () => true, TESTING_GRID_CONFIG.fieldNames);
    expect(columns.map((column) => column.field.name)).not.toContain('Workflow Status');
    expect(columns.find((column) => column.field.name === 'Testing Time')?.kind).toBe('number');
    expect(pickVisibleWorkflowHubGridColumns(columns, null, TESTING_GRID_CONFIG.defaultFieldNames).map((column) => column.field.name))
      .toEqual(['Voltage', 'Tested', 'Testing Time', 'Storage Location']);
  });

  it('never offers Workflow Status in any grid', () => {
    expect(TESTING_GRID_CONFIG.fieldNames).not.toContain('Workflow Status');
    expect(PHOTOGRAPHY_GRID_CONFIG.fieldNames).not.toContain('Workflow Status');
    expect(PHOTOGRAPHY_GRID_CONFIG.defaultFieldNames.every((name) => PHOTOGRAPHY_GRID_CONFIG.fieldNames.includes(name))).toBe(true);
  });
});

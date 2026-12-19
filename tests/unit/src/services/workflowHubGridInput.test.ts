import { describe, expect, it } from 'vitest';
import type { WorkflowHubGridColumn } from '@/services/workflowHubGrid';
import {
  coerceGridPasteValue,
  getNextGridCell,
  isMultiCellPaste,
  parseClipboardGrid,
  planGridPaste,
} from '@/services/workflowHubGridInput';

const column = (name: string, kind: WorkflowHubGridColumn['kind'], choices: string[] = []): WorkflowHubGridColumn => ({
  field: { id: name, name, type: kind === 'number' ? 'currency' : 'singleLineText', editable: true, choices },
  kind,
});

const TEXT = column('Storage Location', 'text');
const COST = column('Cost', 'number');
const TYPE = column('Component Type', 'select', ['Amplifier', 'Turntable']);

describe('getNextGridCell', () => {
  it('moves within the grid and stops at the edges', () => {
    expect(getNextGridCell({ row: 0, col: 0 }, 'ArrowDown', 3, 2)).toEqual({ row: 1, col: 0 });
    expect(getNextGridCell({ row: 1, col: 0 }, 'Enter', 3, 2)).toEqual({ row: 2, col: 0 });
    expect(getNextGridCell({ row: 0, col: 1 }, 'ArrowLeft', 3, 2)).toEqual({ row: 0, col: 0 });
    expect(getNextGridCell({ row: 0, col: 0 }, 'ArrowUp', 3, 2)).toBeNull();
    expect(getNextGridCell({ row: 0, col: 1 }, 'ArrowRight', 3, 2)).toBeNull();
    expect(getNextGridCell({ row: 2, col: 0 }, 'Enter', 3, 2)).toBeNull();
  });
});

describe('parseClipboardGrid', () => {
  it('splits Excel and Sheets clipboard text into rows and cells', () => {
    expect(parseClipboardGrid('a\tb\r\nc\td\r\n')).toEqual([['a', 'b'], ['c', 'd']]);
    expect(parseClipboardGrid('a\t\tc')).toEqual([['a', '', 'c']]);
  });

  it('keeps tabs, line breaks and quotes inside quoted cells', () => {
    expect(parseClipboardGrid('"two\nlines"\t"say ""hi"""\nx\ty')).toEqual([['two\nlines', 'say "hi"'], ['x', 'y']]);
  });

  it('tells a block from a single value', () => {
    expect(isMultiCellPaste('Bin 4')).toBe(false);
    expect(isMultiCellPaste('Bin 4\n')).toBe(false);
    expect(isMultiCellPaste('Bin 4\nBin 5')).toBe(true);
    expect(isMultiCellPaste('Bin 4\t12')).toBe(true);
  });
});

describe('coerceGridPasteValue', () => {
  it('cleans numbers and rejects text in number columns', () => {
    expect(coerceGridPasteValue(COST, '$1,250.50')).toBe('1250.50');
    expect(coerceGridPasteValue(COST, '')).toBe('');
    expect(coerceGridPasteValue(COST, 'about 10')).toBeNull();
  });

  it('matches select choices ignoring case and rejects unknown ones', () => {
    expect(coerceGridPasteValue(TYPE, 'amplifier')).toBe('Amplifier');
    expect(coerceGridPasteValue(TYPE, 'Tuner')).toBeNull();
  });

  it('reads ISO and US dates and rejects impossible ones', () => {
    const date = column('Arrival Date', 'date');
    expect(coerceGridPasteValue(date, '2026-12-01')).toBe('2026-12-01');
    expect(coerceGridPasteValue(date, '3/7/26')).toBe('2026-03-07');
    expect(coerceGridPasteValue(date, '2/30/2026')).toBeNull();
  });

  it('reads checkbox words and flattens line breaks in text', () => {
    const check = column('Tested', 'checkbox');
    expect(coerceGridPasteValue(check, 'Yes')).toBe(true);
    expect(coerceGridPasteValue(check, '0')).toBe(false);
    expect(coerceGridPasteValue(check, 'maybe')).toBeNull();
    expect(coerceGridPasteValue(TEXT, ' Shelf\nA ')).toBe('Shelf A');
  });
});

describe('planGridPaste', () => {
  it('lays the block from the start cell, rejecting misfits and counting what falls off the page', () => {
    const rows = ['rec1', 'rec2'];
    const plan = planGridPaste({ row: 0, col: 1 }, [['950', 'AMPLIFIER', 'extra'], ['abc', 'Tuner'], ['1', '2']], rows, [TEXT, COST, TYPE]);

    expect(plan.cells).toEqual([
      { row: 'rec1', fieldName: 'Cost', value: '950' },
      { row: 'rec1', fieldName: 'Component Type', value: 'Amplifier' },
    ]);
    expect(plan.rejected).toEqual([
      { row: 'rec2', fieldName: 'Cost', raw: 'abc' },
      { row: 'rec2', fieldName: 'Component Type', raw: 'Tuner' },
    ]);
    expect(plan.clipped).toBe(3);
  });
});

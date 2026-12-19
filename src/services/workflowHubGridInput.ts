import type { InventoryDraftValue } from '@/components/tabs/airtable/inventoryDirectoryTypes';
import type { WorkflowHubGridColumn } from '@/services/workflowHubGrid';

/** A cell position within the current grid page: row index into the page's records, column index into the editable columns. */
export interface GridCellPosition {
  row: number;
  col: number;
}

export type GridNavigationKey = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight' | 'Enter';

/** Where a navigation key moves focus, or null at the grid's edge. Enter moves down, as in a spreadsheet. */
export function getNextGridCell(from: GridCellPosition, key: GridNavigationKey, rowCount: number, colCount: number): GridCellPosition | null {
  const next = { ...from };
  if (key === 'ArrowUp') next.row -= 1;
  else if (key === 'ArrowDown' || key === 'Enter') next.row += 1;
  else if (key === 'ArrowLeft') next.col -= 1;
  else next.col += 1;
  return next.row >= 0 && next.row < rowCount && next.col >= 0 && next.col < colCount ? next : null;
}

/**
 * Parses tab-separated text as Excel and Google Sheets put it on the clipboard: rows split on line breaks,
 * cells on tabs, and a cell wrapped in double quotes may hold tabs, line breaks and doubled quotes.
 */
export function parseClipboardGrid(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') { cell += '"'; index += 1; }
      else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"' && cell === '') {
      quoted = true;
    } else if (char === '\t') {
      row.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[index + 1] === '\n') index += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += char;
    }
  }

  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

/** True when pasted text spans more than one cell, so the grid should spread it instead of the input taking it whole. */
export function isMultiCellPaste(text: string): boolean {
  const rows = parseClipboardGrid(text);
  return rows.length > 1 || (rows[0]?.length ?? 0) > 1;
}

const TRUE_WORDS = new Set(['true', 'yes', 'y', '1', 'x', '✓']);
const FALSE_WORDS = new Set(['false', 'no', 'n', '0', '']);

function toIsoDate(value: string): string | null {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(value);
  if (!match) return null;
  const [, month, day, rawYear] = match;
  const year = rawYear.length === 2 ? `20${rawYear}` : rawYear;
  const iso = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  const parsed = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== iso ? null : iso;
}

/** Turns one pasted cell into the column's draft value, or null when it doesn't fit (unknown choice, not a number, bad date). */
export function coerceGridPasteValue(column: WorkflowHubGridColumn, raw: string): InventoryDraftValue | null {
  const value = raw.trim();
  switch (column.kind) {
    case 'number': {
      if (value === '') return '';
      const cleaned = value.replace(/[$,\s]/g, '');
      return Number.isFinite(Number(cleaned)) && cleaned !== '' ? cleaned : null;
    }
    case 'select': {
      if (value === '') return '';
      return column.field.choices.find((choice) => choice.toLowerCase() === value.toLowerCase()) ?? null;
    }
    case 'date':
      return value === '' ? '' : toIsoDate(value);
    case 'checkbox': {
      const word = value.toLowerCase();
      if (TRUE_WORDS.has(word)) return true;
      return FALSE_WORDS.has(word) ? false : null;
    }
    default:
      return raw.replace(/\r?\n/g, ' ').trim();
  }
}

export interface GridPasteCell<Row> {
  row: Row;
  fieldName: string;
  value: InventoryDraftValue;
}

export interface GridPastePlan<Row> {
  cells: GridPasteCell<Row>[];
  rejected: Array<{ row: Row; fieldName: string; raw: string }>;
  /** Pasted cells that fell past the last row or column of the page. */
  clipped: number;
}

/** Lays a pasted block over the grid from the start cell; cells past the page edge are counted, not wrapped. */
export function planGridPaste<Row>(
  start: GridCellPosition,
  block: string[][],
  rows: Row[],
  columns: WorkflowHubGridColumn[],
): GridPastePlan<Row> {
  const plan: GridPastePlan<Row> = { cells: [], rejected: [], clipped: 0 };
  block.forEach((pastedRow, rowOffset) => {
    pastedRow.forEach((raw, colOffset) => {
      const row = rows[start.row + rowOffset];
      const column = columns[start.col + colOffset];
      if (row === undefined || !column) {
        plan.clipped += 1;
        return;
      }
      const value = coerceGridPasteValue(column, raw);
      if (value === null) plan.rejected.push({ row, fieldName: column.field.name, raw });
      else plan.cells.push({ row, fieldName: column.field.name, value });
    });
  });
  return plan;
}

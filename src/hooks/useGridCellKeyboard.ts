import { useCallback, useRef, type ClipboardEvent, type KeyboardEvent } from 'react';
import { getNextGridCell, isMultiCellPaste, type GridCellPosition, type GridNavigationKey } from '@/services/workflowHubGridInput';

const NAVIGATION_KEYS = new Set<string>(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter']);

/** Grid cells carry data-grid-row / data-grid-col; read them back from the focused element. */
function readCellPosition(element: EventTarget | null): GridCellPosition | null {
  if (!(element instanceof HTMLElement)) return null;
  const { gridRow, gridCol } = element.dataset;
  return gridRow === undefined || gridCol === undefined ? null : { row: Number(gridRow), col: Number(gridCol) };
}

/** Left / Right leave a text field only from its edge; number and date fields keep them for editing. */
function horizontalKeyLeavesCell(element: HTMLElement, key: string): boolean {
  if (element instanceof HTMLSelectElement) return true;
  if (!(element instanceof HTMLInputElement)) return false;
  if (element.type === 'checkbox') return true;
  if (element.type !== 'text') return false;
  const { selectionStart, selectionEnd, value } = element;
  if (selectionStart !== selectionEnd) return false;
  return key === 'ArrowLeft' ? selectionStart === 0 : selectionEnd === value.length;
}

interface UseGridCellKeyboardOptions {
  rowCount: number;
  colCount: number;
  /** Called with a pasted block that spans more than one cell; single values paste into the field as usual. */
  onPasteBlock: (start: GridCellPosition, text: string) => void;
}

/** Spreadsheet keys for the grid (#44): arrows and Enter move between cells, a multi-cell paste spreads over the grid. */
export function useGridCellKeyboard({ rowCount, colCount, onPasteBlock }: UseGridCellKeyboardOptions) {
  const containerRef = useRef<HTMLDivElement>(null);

  const onKeyDown = useCallback((event: KeyboardEvent<HTMLElement>) => {
    const position = readCellPosition(event.target);
    if (!position || !NAVIGATION_KEYS.has(event.key) || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
    const target = event.target as HTMLElement;
    if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && !horizontalKeyLeavesCell(target, event.key)) return;

    const next = getNextGridCell(position, event.key as GridNavigationKey, rowCount, colCount);
    event.preventDefault();
    if (!next) return;
    const cell = containerRef.current?.querySelector<HTMLElement>(`[data-grid-row="${next.row}"][data-grid-col="${next.col}"]`);
    cell?.focus();
    if (cell instanceof HTMLInputElement && cell.type === 'text') cell.select();
  }, [colCount, rowCount]);

  const onPaste = useCallback((event: ClipboardEvent<HTMLElement>) => {
    const position = readCellPosition(event.target);
    const text = event.clipboardData.getData('text/plain');
    if (!position || !isMultiCellPaste(text)) return;
    event.preventDefault();
    onPasteBlock(position, text);
  }, [onPasteBlock]);

  return { containerRef, onKeyDown, onPaste };
}

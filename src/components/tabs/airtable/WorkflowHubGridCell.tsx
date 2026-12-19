import type { KeyboardEvent } from 'react';
import type { InventoryDraftValue } from '@/components/tabs/airtable/inventoryDirectoryTypes';
import type { WorkflowHubGridColumn } from '@/services/workflowHubGrid';

interface WorkflowHubGridCellProps {
  column: WorkflowHubGridColumn;
  value: InventoryDraftValue | undefined;
  originalValue: InventoryDraftValue | undefined;
  dirty: boolean;
  disabled: boolean;
  ariaLabel: string;
  /** Row and column within the grid page, read back by the arrow-key and paste handling; left out outside the grid. */
  row?: number;
  col?: number;
  onChange: (value: InventoryDraftValue) => void;
}

const BASE_CLASS = 'h-9 w-full min-w-0 rounded-lg border px-2 text-sm text-[var(--ink)] outline-none transition focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20 disabled:opacity-60';

function asText(value: InventoryDraftValue | undefined): string {
  return typeof value === 'string' ? value : '';
}

/** One editable grid cell; Escape puts back the saved value. */
export function WorkflowHubGridCell({ column, value, originalValue, dirty, disabled, ariaLabel, row, col, onChange }: WorkflowHubGridCellProps) {
  const className = `${BASE_CLASS} ${dirty ? 'border-[var(--accent)] bg-[var(--accent)]/10' : 'border-[var(--line)] bg-[var(--bg)]'}`;
  const gridPosition = row === undefined || col === undefined ? {} : { 'data-grid-row': row, 'data-grid-col': col };
  const revertOnEscape = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && dirty && originalValue !== undefined) {
      event.preventDefault();
      onChange(originalValue);
    }
  };

  if (column.kind === 'checkbox') {
    return (
      <input
        type="checkbox"
        {...gridPosition}
        aria-label={ariaLabel}
        checked={Boolean(value)}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        onKeyDown={revertOnEscape}
        className={`h-4 w-4 accent-[var(--accent)] ${dirty ? 'ring-2 ring-[var(--accent)]/40' : ''}`}
      />
    );
  }

  if (column.kind === 'select') {
    const current = asText(value);
    const choices = current && !column.field.choices.includes(current) ? [current, ...column.field.choices] : column.field.choices;
    return (
      <select {...gridPosition} aria-label={ariaLabel} value={current} disabled={disabled} onChange={(event) => onChange(event.target.value)} onKeyDown={revertOnEscape} className={className}>
        <option value="">—</option>
        {choices.map((choice) => <option key={choice} value={choice}>{choice}</option>)}
      </select>
    );
  }

  return (
    <input
      type={column.kind === 'number' ? 'number' : column.kind === 'date' ? 'date' : 'text'}
      step={column.kind === 'number' ? (column.field.type === 'currency' ? '0.01' : 'any') : undefined}
      {...gridPosition}
      aria-label={ariaLabel}
      value={asText(value)}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={revertOnEscape}
      className={className}
    />
  );
}

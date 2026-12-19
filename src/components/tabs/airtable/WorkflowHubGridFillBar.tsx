import { useState } from 'react';
import { SecondaryActionButton } from '@/components/app/SecondaryActionButton';
import type { InventoryDraftValue } from '@/components/tabs/airtable/inventoryDirectoryTypes';
import { WorkflowHubGridCell } from '@/components/tabs/airtable/WorkflowHubGridCell';
import type { WorkflowHubGridColumn } from '@/services/workflowHubGrid';

interface WorkflowHubGridFillBarProps {
  columns: WorkflowHubGridColumn[];
  /** Selected rows that the current search and filters show; only these are filled. */
  selectedCount: number;
  /** Selected rows hidden by the current search or filters. */
  hiddenSelectedCount: number;
  disabled: boolean;
  onFill: (column: WorkflowHubGridColumn, value: InventoryDraftValue) => void;
  onClearSelection: () => void;
}

const SELECT_CLASS = 'h-9 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20';

/** "Set a column for the selected rows" (#44): pick a field and a value, then apply it as drafts for Save all. */
export function WorkflowHubGridFillBar({ columns, selectedCount, hiddenSelectedCount, disabled, onFill, onClearSelection }: WorkflowHubGridFillBarProps) {
  const [fieldName, setFieldName] = useState('');
  const [value, setValue] = useState<InventoryDraftValue>('');
  const column = columns.find((candidate) => candidate.field.name === fieldName) ?? columns[0];
  if (selectedCount + hiddenSelectedCount === 0 || !column) return null;

  const chooseField = (name: string) => {
    setFieldName(name);
    setValue(columns.find((candidate) => candidate.field.name === name)?.kind === 'checkbox' ? false : '');
  };

  return (
    <div role="group" aria-label="Fill selected rows" className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--panel)] px-4 py-3">
      <p className="m-0 mr-1 text-sm text-[var(--ink)]">
        <strong>{selectedCount}</strong> {selectedCount === 1 ? 'row' : 'rows'} selected
        {hiddenSelectedCount > 0 ? <span className="text-[var(--muted)]"> ({hiddenSelectedCount} more hidden by filters)</span> : null}
      </p>
      <label className="flex items-center gap-2 text-sm text-[var(--muted)]">
        Set
        <select aria-label="Field to set" value={column.field.name} disabled={disabled} onChange={(event) => chooseField(event.target.value)} className={SELECT_CLASS}>
          {columns.map((candidate) => <option key={candidate.field.name} value={candidate.field.name}>{candidate.field.name}</option>)}
        </select>
      </label>
      <span className="text-sm text-[var(--muted)]">to</span>
      <div className="w-48">
        <WorkflowHubGridCell
          column={column}
          value={value}
          originalValue={undefined}
          dirty={false}
          disabled={disabled}
          ariaLabel={`New ${column.field.name}`}
          onChange={setValue}
        />
      </div>
      <SecondaryActionButton type="button" disabled={disabled || selectedCount === 0} onClick={() => onFill(column, value)}>
        Apply to {selectedCount} {selectedCount === 1 ? 'row' : 'rows'}
      </SecondaryActionButton>
      <button type="button" disabled={disabled} onClick={onClearSelection} className="ml-auto text-sm text-[var(--muted)] underline-offset-2 hover:text-[var(--ink)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40">
        Clear selection
      </button>
    </div>
  );
}

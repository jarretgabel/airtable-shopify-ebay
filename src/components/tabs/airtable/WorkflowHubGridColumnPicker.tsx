import { useEffect, useRef } from 'react';
import type { WorkflowHubGridColumn } from '@/services/workflowHubGrid';

interface WorkflowHubGridColumnPickerProps {
  available: WorkflowHubGridColumn[];
  visible: WorkflowHubGridColumn[];
  /** Locked while there are unsaved edits, like the List | Grid toggle. */
  disabled: boolean;
  /** New visible column names in grid order, or null to go back to the defaults. */
  onChange: (names: string[] | null) => void;
}

/** Column picker for the Workflow Hub grid (#44): a disclosure with one checkbox per available field. */
export function WorkflowHubGridColumnPicker({ available, visible, disabled, onChange }: WorkflowHubGridColumnPickerProps) {
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const visibleNames = new Set(visible.map((column) => column.field.name));

  useEffect(() => {
    if (disabled && detailsRef.current) detailsRef.current.open = false;
  }, [disabled]);

  // Close when focus or a click lands outside the panel, or on Escape.
  useEffect(() => {
    const close = (event: Event) => {
      const details = detailsRef.current;
      if (!details?.open) return;
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !details.contains(event.target as Node)) details.open = false;
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('focusin', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('focusin', close);
      document.removeEventListener('keydown', close);
    };
  }, []);

  const toggle = (name: string, checked: boolean) => {
    const next = available.map((column) => column.field.name).filter((candidate) => (candidate === name ? checked : visibleNames.has(candidate)));
    onChange(next);
  };

  return (
    <details ref={detailsRef} className="relative shrink-0">
      <summary
        aria-disabled={disabled}
        onClick={(event) => { if (disabled) event.preventDefault(); }}
        className={[
          'flex h-[42px] cursor-pointer list-none items-center rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 text-sm font-semibold text-[var(--ink)] transition',
          'hover:border-[var(--accent)]/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40',
          disabled ? 'cursor-not-allowed opacity-50' : '',
        ].join(' ')}
      >
        Columns ({visible.length}/{available.length})
      </summary>
      <fieldset className="absolute right-0 z-30 mt-2 max-h-[60vh] w-64 overflow-y-auto rounded-xl border border-[var(--line)] bg-[var(--panel)] p-3 shadow-lg">
        <legend className="sr-only">Grid columns</legend>
        {available.map((column) => (
          <label key={column.field.name} className="flex cursor-pointer items-center gap-2 rounded-md px-1 py-1 text-sm text-[var(--ink)] hover:bg-[var(--line)]">
            <input
              type="checkbox"
              checked={visibleNames.has(column.field.name)}
              disabled={visibleNames.size === 1 && visibleNames.has(column.field.name)}
              onChange={(event) => toggle(column.field.name, event.target.checked)}
              className="h-4 w-4 accent-[var(--accent)]"
            />
            {column.field.name}
          </label>
        ))}
        <button
          type="button"
          onClick={() => onChange(null)}
          className="mt-2 w-full rounded-lg border border-[var(--line)] px-2 py-1.5 text-sm text-[var(--muted)] hover:text-[var(--ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
        >
          Reset to default columns
        </button>
      </fieldset>
    </details>
  );
}

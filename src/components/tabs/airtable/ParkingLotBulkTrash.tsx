import { useEffect, useRef, useState } from 'react';
import { tabFormControlBaseClass } from '@/components/tabs/uiClasses';
import type { SelectionState } from '@/hooks/useRecordSelection';
import {
  applyUsedGearWorkflowNoteTemplate,
  getUsedGearWorkflowNoteTemplates,
} from '@/services/usedGearWorkflowNoteTemplates';

interface SelectCheckboxProps {
  label: string;
  state: SelectionState;
  onToggle: () => void;
}

/** A row, batch or page checkbox; shows a dash when only some of its rows are selected. */
export function SelectCheckbox({ label, state, onToggle }: SelectCheckboxProps) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = state === 'some';
  }, [state]);

  return (
    <input
      ref={ref}
      type="checkbox"
      aria-label={label}
      checked={state === 'all'}
      onChange={onToggle}
      className="h-4 w-4 cursor-pointer accent-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
    />
  );
}

interface ParkingLotSelectionBarProps {
  count: number;
  onSendToTrash: () => void;
  onClear: () => void;
}

export function ParkingLotSelectionBar({ count, onSendToTrash, onClear }: ParkingLotSelectionBarProps) {
  return (
    <div role="region" aria-label="Selected Parking Lot items" className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--line)] bg-[var(--panel)] px-4 py-2.5">
      <span className="text-sm font-semibold text-[var(--ink)]">{count} selected</span>
      <button
        type="button"
        onClick={onSendToTrash}
        className="rounded-lg border border-[var(--chip-danger-border)] bg-[var(--chip-danger-bg)] px-3 py-1.5 text-sm font-semibold text-[var(--chip-danger-ink)] transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
      >
        Send to Trash
      </button>
      <button
        type="button"
        onClick={onClear}
        className="rounded-lg px-2 py-1.5 text-sm text-[var(--muted)] transition hover:text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
      >
        Clear selection
      </button>
    </div>
  );
}

interface ParkingLotBulkTrashDialogProps {
  count: number;
  saving: boolean;
  error: string | null;
  onConfirm: (reason: string) => void;
  onCancel: () => void;
}

/** Asks for one unqualified reason for every selected row before they move to Trash Review. */
export function ParkingLotBulkTrashDialog({ count, saving, error, onConfirm, onCancel }: ParkingLotBulkTrashDialogProps) {
  const [reason, setReason] = useState('');
  const templates = getUsedGearWorkflowNoteTemplates('unqualified-reason');
  const itemLabel = count === 1 ? '1 item' : `${count} items`;

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) onCancel();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onCancel, saving]);

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/85 px-5 backdrop-blur-sm">
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="bulk-trash-title"
        className="w-full max-w-xl rounded-[1.4rem] border border-[var(--line)] bg-[var(--panel)] p-6 shadow-[0_30px_60px_rgba(0,0,0,0.5)]"
        onSubmit={(event) => {
          event.preventDefault();
          if (reason.trim()) onConfirm(reason);
        }}
      >
        <h2 id="bulk-trash-title" className="m-0 text-2xl font-semibold tracking-tight text-[var(--ink)]">Send {itemLabel} to Trash?</h2>
        <p className="mt-3 text-sm leading-6 text-[var(--muted)]">
          They leave the Parking Lot as Unqualified and move to Trash Review, where they can be restored. The reason below is saved on each one.
        </p>
        <label className="mt-4 block">
          <span className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--muted)]">Unqualified reason</span>
          <textarea
            autoFocus
            required
            rows={4}
            value={reason}
            onChange={(event) => setReason(event.currentTarget.value)}
            className={`mt-2 ${tabFormControlBaseClass}`}
          />
        </label>
        <div className="mt-3 flex flex-wrap gap-2">
          {templates.map((template) => (
            <button
              key={template.id}
              type="button"
              onClick={() => setReason((current) => applyUsedGearWorkflowNoteTemplate(current, template.value))}
              className="rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--ink)] transition hover:border-[var(--accent)]/45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
            >
              {template.label}
            </button>
          ))}
        </div>
        {error ? <p role="alert" className="mt-4 text-sm text-[var(--chip-danger-ink)]">{error}</p> : null}
        <div className="mt-5 flex flex-wrap justify-end gap-3">
          <button
            type="button"
            disabled={saving}
            onClick={onCancel}
            className="rounded-xl border border-[var(--line)] px-4 py-2.5 text-sm font-semibold text-[var(--ink)] transition hover:bg-[var(--line)] disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || reason.trim().length === 0}
            className="rounded-xl border border-[var(--chip-danger-border)] bg-[var(--chip-danger-bg)] px-4 py-2.5 text-sm font-semibold text-[var(--chip-danger-ink)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? 'Sending...' : `Send ${itemLabel} to Trash`}
          </button>
        </div>
      </form>
    </div>
  );
}

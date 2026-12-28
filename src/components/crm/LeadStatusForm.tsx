import { useId, useState } from 'react';
import type { LeadStatus } from '@/services/app-api/crm';
import { CrmDrawer } from './CrmDrawer';
import { Field, fieldClass, SaveFooter } from './formParts';
import { LEAD_STATUS_LABELS, PICKABLE_STATUSES } from './leadStatus';
import { useCrmLists } from './useCrmLists';
import { useSave } from './useSave';

/** Where the lead has got to. One click saves; Unqualified asks why first. */
export function LeadStatusPicker({ status, saving, error, onPick }: { status: LeadStatus; saving: boolean; error: string | null; onPick: (status: LeadStatus) => void }) {
  return (
    <div className="space-y-2">
      <div role="group" aria-label="Lead status" aria-busy={saving} className="flex flex-wrap gap-1.5">
        {PICKABLE_STATUSES.map((option) => {
          const on = option === status;
          return (
            <button
              key={option}
              type="button"
              aria-pressed={on}
              disabled={saving}
              onClick={() => { if (!on || option === 'unqualified') onPick(option); }}
              className={`rounded-full border px-3 py-1.5 text-sm font-semibold transition disabled:cursor-wait disabled:opacity-60 ${on ? 'border-[var(--accent)] bg-[var(--accent-soft-bg)] text-[var(--accent)]' : 'border-[var(--line)] text-[var(--ink)] hover:border-[var(--accent)]'}`}
            >
              {LEAD_STATUS_LABELS[option]}
            </button>
          );
        })}
      </div>
      {error ? <p role="alert" className="m-0 text-sm text-[var(--chip-danger-ink)]">{error}</p> : null}
    </div>
  );
}

/** Why a lead is unqualified. It leaves the open leads once this is saved. */
export function UnqualifiedDrawer({ name, reason: saved, isRequest, onSave, onClose }: { name: string; reason: string | null; isRequest: boolean; onSave: (reason: string) => Promise<void>; onClose: () => void }) {
  const id = useId();
  const [reason, setReason] = useState(saved ?? '');
  const [touched, setTouched] = useState(false);
  const { saving, error, run } = useSave();
  const list = useCrmLists()['lead-reason'];
  // A reason that is no longer on the list stays pickable.
  const reasons = reason && !list.includes(reason) ? [reason, ...list] : list;
  const problem = reason ? undefined : 'Say why it is unqualified.';
  const shown = touched ? problem : undefined;
  const close = () => { if (!saving) onClose(); };

  return (
    <CrmDrawer title="Unqualified" subtitle={name} onClose={close}>
      <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => { event.preventDefault(); setTouched(true); if (!problem) void run(() => onSave(reason)); }} noValidate aria-label="Unqualified">
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          <Field id={`${id}-reason`} label="Why?" error={shown}>
            <select id={`${id}-reason`} value={reason} onChange={(event) => setReason(event.target.value)} onBlur={() => setTouched(true)} className={`${fieldClass} ${shown ? 'border-[var(--chip-danger-border)]' : 'border-[var(--line)]'}`}>
              <option value="">Pick a reason</option>
              {reasons.map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
          </Field>
          <p className="m-0 mt-3 text-xs text-[var(--muted)]">It moves to Unqualified leads.{isRequest ? ' The gear stays in Quote Requests until you reject it there.' : ''}</p>
        </div>
        <SaveFooter id={id} problems={problem ? 1 : 0} saving={saving} error={error} saveLabel="Save" onCancel={close} />
      </form>
    </CrmDrawer>
  );
}

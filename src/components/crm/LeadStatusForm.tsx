import { useId, useState } from 'react';
import type { LeadStatus } from '@/services/app-api/crm';
import { CrmDrawer } from './CrmDrawer';
import { Field, fieldClass, SaveOffFooter, Section } from './formParts';
import { LEAD_REASONS, LEAD_STATUS_LABELS, PICKABLE_STATUSES, validateLeadStatus, type LeadStatusDraft } from './leadStatus';

/** Change a lead's status. Save is off until the app has a leads table. */
export function LeadStatusDrawer({ name, status, reason, onClose }: { name: string; status: LeadStatus; reason: string | null; onClose: () => void }) {
  const id = useId();
  const [draft, setDraft] = useState<LeadStatusDraft>({ status, reason: reason ?? '' });
  const [touched, setTouched] = useState(false);
  const errors = validateLeadStatus(draft);
  const shown = touched ? errors.reason : undefined;
  // A reason typed on the intake form may not be on this list; keep it pickable.
  const reasons = draft.reason && !LEAD_REASONS.includes(draft.reason) ? [draft.reason, ...LEAD_REASONS] : LEAD_REASONS;

  return (
    <CrmDrawer title="Lead status" subtitle={name} onClose={onClose}>
      <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => event.preventDefault()} noValidate aria-label="Lead status">
        <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-5 py-5 sm:px-6">
          <Section title="Where is it?">
            <div className="grid gap-2" role="radiogroup" aria-label="Status">
              {PICKABLE_STATUSES.map((option) => {
                const on = draft.status === option;
                return (
                  <button
                    key={option}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setDraft((current) => ({ ...current, status: option }))}
                    className={`rounded-lg border px-3 py-2.5 text-left text-sm font-semibold transition ${on ? 'border-[var(--accent)] bg-[var(--accent-soft-bg)] text-[var(--accent)]' : 'border-[var(--line)] text-[var(--ink)] hover:border-[var(--accent)]'}`}
                  >
                    {LEAD_STATUS_LABELS[option]}
                  </button>
                );
              })}
            </div>
          </Section>
          {draft.status === 'unqualified' ? (
            <Field id={`${id}-reason`} label="Why?" error={shown}>
              <select id={`${id}-reason`} value={draft.reason} onChange={(event) => setDraft((current) => ({ ...current, reason: event.target.value }))} onBlur={() => setTouched(true)} className={`${fieldClass} ${shown ? 'border-[var(--chip-danger-border)]' : 'border-[var(--line)]'}`}>
                <option value="">Pick a reason</option>
                {reasons.map((option) => <option key={option} value={option}>{option}</option>)}
              </select>
              <p className="m-0 mt-2 text-xs text-[var(--muted)]">To take the gear out of quote requests today, use Accept or reject on the lead.</p>
            </Field>
          ) : null}
        </div>
        <SaveOffFooter id={id} problems={Object.keys(errors).length} note="Saving is off in this preview. The database needs a leads table first." saveLabel="Save status" onCancel={onClose} />
      </form>
    </CrmDrawer>
  );
}

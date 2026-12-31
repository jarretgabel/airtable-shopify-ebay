import type { CrmLeadTriage, TriageFeedback } from '@/services/app-api/crm';
import { leadName, type CrmLead } from './leads';
import { useSave } from './useSave';

const ANSWERS: Array<{ value: TriageFeedback; label: string }> = [{ value: 'agree', label: 'Agree' }, { value: 'not-junk', label: 'Not junk' }];

/** Why the AI check would throw a lead out, and whether the team agrees. Clicking the chosen answer again takes it back. */
export function TriageAnswer({ lead, triage, onAnswer, onDecline }: { lead: CrmLead; triage: CrmLeadTriage; onAnswer: (feedback: TriageFeedback | null) => Promise<void>; onDecline: () => void }) {
  const { saving, error, run } = useSave();
  return (
    <div className="flex basis-full flex-col gap-2 px-4 pb-3.5 sm:px-5 md:flex-row md:items-center md:justify-between md:gap-4">
      <p className="m-0 min-w-0 text-sm text-[var(--muted)]">{triage.explanation ?? 'No reason given.'}</p>
      <div role="group" aria-label={`Is the lead from ${leadName(lead)} junk?`} className="flex shrink-0 flex-wrap items-center gap-1.5 md:justify-end">
        {ANSWERS.map(({ value, label }) => {
          const on = triage.feedback === value;
          return (
            <button
              key={value}
              type="button"
              aria-pressed={on}
              disabled={saving}
              onClick={() => void run(() => onAnswer(on ? null : value))}
              className={`rounded-full border px-3 py-1 text-sm font-semibold transition disabled:opacity-60 ${on ? 'border-[var(--accent)] bg-[var(--accent-soft-bg)] text-[var(--accent)]' : 'border-[var(--line)] text-[var(--ink)] hover:border-[var(--accent)]'}`}
            >
              {label}
            </button>
          );
        })}
        <button type="button" aria-label={`Prepare a decline for ${leadName(lead)}`} onClick={onDecline} className="rounded-full border border-[var(--line)] px-3 py-1 text-sm font-semibold text-[var(--ink)] transition hover:border-[var(--accent)]">Prepare decline</button>
        {error ? <p role="alert" className="m-0 basis-full text-sm text-[var(--chip-danger-ink)] md:text-right">{error}</p> : null}
      </div>
    </div>
  );
}

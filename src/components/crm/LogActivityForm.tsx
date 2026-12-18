import { useId, useMemo, useState } from 'react';
import type { InteractionKind } from '@/services/app-api/dashboard';
import { CrmDrawer } from './CrmDrawer';
import { ACTIVITY_KINDS, ACTIVITY_TEXT_LIMIT, newActivityDraft, validateActivity, type ActivityDraft } from './activityForm';

const SAVE_OFF_NOTE = 'Saving is off in this preview so nothing is written to the shared database.';

const PLACEHOLDERS: Record<InteractionKind, string> = {
  call: 'e.g. Called about the McIntosh pair. Wants an offer by Friday.',
  email: 'e.g. Sent photos of the turntable and the shipping quote.',
  text: 'e.g. Texted to confirm Saturday pickup.',
  visit: 'e.g. Came by the showroom, listened to the Klipsch.',
  note: 'e.g. Prefers calls after 5pm.',
  other: 'What happened?',
};

const fieldClass = 'w-full rounded-lg border bg-[var(--bg)] px-3 py-2 text-sm text-[var(--ink)] outline-none transition placeholder:text-[var(--muted)] focus:border-[var(--accent)]';

/** Log a call, email, text, visit or note against a contact, with an optional follow-up. Save is off in this preview. */
export function LogActivityForm({ initialKind = 'call', onCancel }: { initialKind?: InteractionKind; onCancel: () => void }) {
  const id = useId();
  const [draft, setDraft] = useState<ActivityDraft>(() => newActivityDraft(initialKind));
  const [touched, setTouched] = useState<Partial<Record<keyof ActivityDraft, boolean>>>({});
  const errors = useMemo(() => validateActivity(draft), [draft]);
  const problems = Object.keys(errors).length;
  const set = <K extends keyof ActivityDraft>(key: K, value: ActivityDraft[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const touch = (key: keyof ActivityDraft) => setTouched((current) => ({ ...current, [key]: true }));
  const shown = (key: 'summary' | 'followUpDate' | 'followUpNote') => (touched[key] ? errors[key] : undefined);
  const border = (key: 'summary' | 'followUpDate' | 'followUpNote') => (shown(key) ? 'border-[var(--chip-danger-border)]' : 'border-[var(--line)]');

  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => event.preventDefault()} noValidate aria-label="Log activity">
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-6 py-5">
        <fieldset className="m-0 border-0 p-0">
          <legend data-own-color className="mb-3 p-0 text-[0.72rem] font-bold uppercase tracking-[0.16em] text-[var(--heading-ink)]">What kind</legend>
          <div className="grid grid-cols-5 gap-1 rounded-xl border border-[var(--line)] bg-[var(--bg)] p-1" role="radiogroup" aria-label="Activity type">
            {ACTIVITY_KINDS.map(({ kind, label }) => (
              <button
                key={kind}
                type="button"
                role="radio"
                aria-checked={draft.kind === kind}
                onClick={() => set('kind', kind)}
                className={`rounded-lg px-1 py-2 text-sm font-semibold transition ${draft.kind === kind ? 'bg-[var(--accent)] text-[var(--accent-ink)]' : 'text-[var(--muted)] hover:text-[var(--ink)]'}`}
              >
                {label}
              </button>
            ))}
          </div>
        </fieldset>

        <div>
          <label htmlFor={`${id}-summary`} className="mb-1.5 flex items-baseline justify-between text-xs font-semibold text-[var(--ink)]">
            <span>What happened</span>
            <span className="font-normal text-[var(--muted)]">{draft.summary.trim().length.toLocaleString('en-US')} / {ACTIVITY_TEXT_LIMIT.toLocaleString('en-US')}</span>
          </label>
          <textarea
            id={`${id}-summary`}
            rows={5}
            value={draft.summary}
            onChange={(event) => set('summary', event.target.value)}
            onBlur={() => touch('summary')}
            placeholder={PLACEHOLDERS[draft.kind]}
            className={`${fieldClass} ${border('summary')} resize-y leading-relaxed`}
          />
          {shown('summary') ? <p className="m-0 mt-1 text-xs text-[var(--chip-danger-ink)]">{errors.summary}</p> : null}
          <p className="m-0 mt-1.5 text-xs text-[var(--muted)]">Saved with your name and the time.</p>
        </div>

        <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-4">
          <label className="flex cursor-pointer items-center justify-between gap-3">
            <span>
              <span className="block text-sm font-semibold text-[var(--ink)]">Set a follow-up</span>
              <span className="block text-xs text-[var(--muted)]">Shows on the Follow-ups page when it's due.</span>
            </span>
            <input
              type="checkbox"
              aria-label="Set a follow-up"
              checked={draft.followUp}
              onChange={(event) => set('followUp', event.target.checked)}
              className="h-5 w-5 shrink-0 accent-[var(--accent)]"
            />
          </label>
          {draft.followUp ? (
            <div className="mt-4 space-y-3">
              <div>
                <label htmlFor={`${id}-date`} className="mb-1.5 block text-xs font-semibold text-[var(--ink)]">Due</label>
                <input
                  id={`${id}-date`}
                  type="date"
                  value={draft.followUpDate}
                  onChange={(event) => { touch('followUpDate'); set('followUpDate', event.target.value); }}
                  className={`${fieldClass} ${border('followUpDate')} [color-scheme:dark]`}
                />
                {shown('followUpDate') ? <p className="m-0 mt-1 text-xs text-[var(--chip-danger-ink)]">{errors.followUpDate}</p> : null}
              </div>
              <div>
                <label htmlFor={`${id}-fnote`} className="mb-1.5 block text-xs font-semibold text-[var(--ink)]">Follow up on</label>
                <input
                  id={`${id}-fnote`}
                  value={draft.followUpNote}
                  onChange={(event) => set('followUpNote', event.target.value)}
                  onBlur={() => touch('followUpNote')}
                  placeholder="e.g. Send the offer"
                  className={`${fieldClass} ${border('followUpNote')}`}
                />
                {shown('followUpNote') ? <p className="m-0 mt-1 text-xs text-[var(--chip-danger-ink)]">{errors.followUpNote}</p> : null}
              </div>
            </div>
          ) : null}
        </div>
      </div>

      <div className="border-t border-[var(--line)] px-6 py-4">
        <p id={`${id}-save-note`} className="m-0 mb-3 flex items-center gap-2 text-xs text-[var(--muted)]">
          <span className={`inline-block h-2 w-2 shrink-0 rounded-full ${problems === 0 ? 'bg-[var(--chip-success-ink)]' : 'bg-[var(--chip-warning-ink)]'}`} aria-hidden="true" />
          <span>{problems === 0 ? 'Ready to save.' : `${problems} thing${problems === 1 ? '' : 's'} to finish.`} {SAVE_OFF_NOTE}</span>
        </p>
        <div className="flex gap-2">
          <button type="button" onClick={onCancel} className="inline-flex flex-1 items-center justify-center rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm font-semibold text-[var(--ink)] hover:border-[var(--accent)]">Cancel</button>
          <button type="submit" disabled aria-describedby={`${id}-save-note`} className="inline-flex flex-1 cursor-not-allowed items-center justify-center rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-ink)] opacity-45">
            Save {ACTIVITY_KINDS.find((item) => item.kind === draft.kind)?.label.toLowerCase() ?? 'activity'}
          </button>
        </div>
      </div>
    </form>
  );
}

/** The Log activity form in the right-hand panel, for a profile page. */
export function LogActivityDrawer({ name, initialKind, onClose }: { name: string; initialKind?: InteractionKind; onClose: () => void }) {
  return (
    <CrmDrawer title="Log activity" subtitle={name} onClose={onClose}>
      <LogActivityForm initialKind={initialKind} onCancel={onClose} />
    </CrmDrawer>
  );
}

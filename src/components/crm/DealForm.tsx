import { useId, useMemo, useState } from 'react';
import { CrmDrawer } from './CrmDrawer';
import { ContactPicker, Field, fieldClass, SaveOffFooter, Section } from './formParts';
import {
  DEAL_TRACK_HINTS, DEAL_TRACK_LABELS, DEAL_TRACKS, emptyDeal, STAGE_LABELS, TRACK_STAGES, validateDeal,
  type DealDraft, type DealErrors,
} from './pipeline';

const SAVE_OFF_NOTE = 'Saving is off in this preview. The database needs a deals table first.';

/** New deal or Edit deal. Save is off until the deals table exists. */
export function DealForm({ initial, onCancel }: { initial?: DealDraft; onCancel: () => void }) {
  const id = useId();
  const [draft, setDraft] = useState<DealDraft>(initial ?? emptyDeal());
  const [touched, setTouched] = useState<Partial<Record<keyof DealErrors, boolean>>>({});
  const errors = useMemo(() => validateDeal(draft), [draft]);
  const problems = Object.keys(errors).length;
  const set = <K extends keyof DealDraft>(key: K, value: DealDraft[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const touch = (key: keyof DealErrors) => setTouched((current) => ({ ...current, [key]: true }));
  const shown = (key: keyof DealErrors) => (touched[key] ? errors[key] : undefined);
  const border = (key: keyof DealErrors) => (shown(key) ? 'border-[var(--chip-danger-border)]' : 'border-[var(--line)]');

  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => event.preventDefault()} noValidate aria-label="Deal">
      <div className="flex min-h-0 flex-1 flex-col gap-7 overflow-y-auto px-5 py-5 sm:px-6">
        <Section title="Deal">
          <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Track">
            {DEAL_TRACKS.map((track) => {
              const on = draft.track === track;
              return (
                <button
                  key={track}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  aria-label={`${DEAL_TRACK_LABELS[track]}: ${DEAL_TRACK_HINTS[track]}`}
                  onClick={() => setDraft((current) => ({ ...current, track, stage: TRACK_STAGES[track].includes(current.stage) ? current.stage : TRACK_STAGES[track][0] }))}
                  className={`rounded-lg border px-3 py-2 text-left transition ${on ? 'border-[var(--accent)] bg-[var(--accent-soft-bg)]' : 'border-[var(--line)] hover:border-[var(--accent)]'}`}
                >
                  <span className={`block text-sm font-semibold ${on ? 'text-[var(--accent)]' : 'text-[var(--ink)]'}`}>{DEAL_TRACK_LABELS[track]}</span>
                  <span className="block text-[0.72rem] leading-snug text-[var(--muted)]">{DEAL_TRACK_HINTS[track]}</span>
                </button>
              );
            })}
          </div>
          <Field id={`${id}-title`} label="What's the deal" error={shown('title')}>
            <input id={`${id}-title`} value={draft.title} onChange={(event) => set('title', event.target.value)} onBlur={() => touch('title')} placeholder='e.g. "McIntosh MC275 trade-in"' className={`${fieldClass} ${border('title')}`} />
          </Field>
          <Field id={`${id}-contact`} label="With" error={shown('contact')}>
            <ContactPicker
              id={`${id}-contact`}
              draft={draft}
              invalid={Boolean(shown('contact'))}
              onPick={(contact) => setDraft((current) => ({ ...current, contactId: contact.id, contactLabel: contact.name ?? contact.email }))}
              onType={(text) => setDraft((current) => ({ ...current, contactId: null, contactLabel: text }))}
              onBlur={() => touch('contact')}
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id={`${id}-stage`} label="Stage" error={shown('stage')}>
              <select id={`${id}-stage`} value={draft.stage} onChange={(event) => set('stage', event.target.value as DealDraft['stage'])} className={`${fieldClass} ${border('stage')}`}>
                {TRACK_STAGES[draft.track].map((stage) => <option key={stage} value={stage}>{STAGE_LABELS[stage]}</option>)}
              </select>
            </Field>
            <Field id={`${id}-value`} label="Value" hint="Optional" error={shown('value')}>
              <input id={`${id}-value`} value={draft.value} onChange={(event) => set('value', event.target.value)} onBlur={() => touch('value')} inputMode="decimal" placeholder="$0" className={`${fieldClass} ${border('value')}`} />
            </Field>
          </div>
        </Section>

        <Section title="Next">
          <Field id={`${id}-next`} label="Next step" hint="Optional">
            <input id={`${id}-next`} value={draft.nextStep} onChange={(event) => set('nextStep', event.target.value)} placeholder="e.g. Send photos and an offer" className={`${fieldClass} border-[var(--line)]`} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id={`${id}-owner`} label="Owner" hint="Optional">
              <input id={`${id}-owner`} value={draft.owner} onChange={(event) => set('owner', event.target.value)} placeholder="Who's on it" className={`${fieldClass} border-[var(--line)]`} />
            </Field>
            <Field id={`${id}-date`} label="Expected" hint="Optional" error={shown('expectedOn')}>
              <input id={`${id}-date`} type="date" value={draft.expectedOn} onChange={(event) => set('expectedOn', event.target.value)} onBlur={() => touch('expectedOn')} className={`${fieldClass} ${border('expectedOn')}`} />
            </Field>
          </div>
        </Section>

        <Section title="Notes">
          <textarea id={`${id}-notes`} aria-label="Notes" rows={4} maxLength={2000} value={draft.notes} onChange={(event) => set('notes', event.target.value)} placeholder="Condition, what they want, anything agreed…" className={`${fieldClass} resize-y border-[var(--line)] leading-relaxed`} />
        </Section>
      </div>

      <SaveOffFooter id={id} problems={problems} note={SAVE_OFF_NOTE} saveLabel="Save deal" onCancel={onCancel} />
    </form>
  );
}

export function DealFormDrawer({ title, subtitle, initial, onClose }: { title: string; subtitle?: string; initial?: DealDraft; onClose: () => void }) {
  return (
    <CrmDrawer title={title} subtitle={subtitle} onClose={onClose}>
      <DealForm initial={initial} onCancel={onClose} />
    </CrmDrawer>
  );
}

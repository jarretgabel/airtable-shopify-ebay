import { useId, useMemo, useState } from 'react';
import { displayName } from './contactDirectory';
import { CrmDrawer } from './CrmDrawer';
import { useAuthStore } from '@/stores/auth/authStore';
import { ContactPicker, Field, fieldClass, SaveFooter, Section } from './formParts';
import { mentionable, personName } from './noteDraft';
import {
  CLOSE_REASONS, DEAL_TRACK_HINTS, DEAL_TRACK_LABELS, DEAL_TRACKS, emptyDeal, STAGE_LABELS, TRACK_STAGES, validateDeal,
  type DealDraft, type DealErrors,
} from './pipeline';
import { useCrmLists } from './useCrmLists';
import { useSave } from './useSave';

/** New deal or Edit deal. */
export function DealFormDrawer({ title, subtitle, initial, onSave, onClose }: { title: string; subtitle?: string; initial?: DealDraft; onSave: (draft: DealDraft) => Promise<void>; onClose: () => void }) {
  const id = useId();
  const [draft, setDraft] = useState<DealDraft>(initial ?? emptyDeal());
  const [touched, setTouched] = useState<Partial<Record<keyof DealErrors, boolean>>>({});
  const errors = useMemo(() => validateDeal(draft), [draft]);
  const lists = useCrmLists();
  const withCurrent = (list: string[], current: string | null) => (current && !list.includes(current) ? [current, ...list] : list);
  const reasons = CLOSE_REASONS[draft.stage] && withCurrent(lists[draft.stage === 'lost' ? 'deal-lost-reason' : 'deal-unqualified-reason'], draft.closeReason);
  const sources = withCurrent(lists.source, draft.source);
  const problems = Object.keys(errors).length;
  const { saving, error, run } = useSave();
  const users = useAuthStore((state) => state.users);
  const owners = mentionable(users, null);
  const close = () => { if (!saving) onClose(); };
  const submit = () => {
    setTouched({ title: true, contact: true, value: true, expectedOn: true, stage: true, closeReason: true });
    if (!problems) void run(() => onSave(draft));
  };
  const set = <K extends keyof DealDraft>(key: K, value: DealDraft[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const touch = (key: keyof DealErrors) => setTouched((current) => ({ ...current, [key]: true }));
  const shown = (key: keyof DealErrors) => (touched[key] ? errors[key] : undefined);
  const border = (key: keyof DealErrors) => (shown(key) ? 'border-[var(--chip-danger-border)]' : 'border-[var(--line)]');

  return (
    <CrmDrawer title={title} subtitle={subtitle} onClose={close}>
      <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => { event.preventDefault(); submit(); }} noValidate aria-label="Deal">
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
                looseNote="The deal keeps this name."
                onPick={(contact) => setDraft((current) => ({ ...current, contactId: contact.id, contactLabel: displayName(contact) }))}
                onType={(text) => setDraft((current) => ({ ...current, contactId: null, contactLabel: text }))}
                onBlur={() => touch('contact')}
              />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id={`${id}-stage`} label="Stage" error={shown('stage')}>
                <select id={`${id}-stage`} value={draft.stage} onChange={(event) => setDraft((current) => ({ ...current, stage: event.target.value as DealDraft['stage'], closeReason: '' }))} className={`${fieldClass} ${border('stage')}`}>
                  {TRACK_STAGES[draft.track].map((stage) => <option key={stage} value={stage}>{STAGE_LABELS[stage]}</option>)}
                </select>
              </Field>
              <Field id={`${id}-value`} label="Value" hint="Optional" error={shown('value')}>
                <input id={`${id}-value`} value={draft.value} onChange={(event) => set('value', event.target.value)} onBlur={() => touch('value')} inputMode="decimal" placeholder="$0" className={`${fieldClass} ${border('value')}`} />
              </Field>
            </div>
            <Field id={`${id}-source`} label="Came from" hint="Optional">
              <select id={`${id}-source`} value={draft.source ?? ''} onChange={(event) => set('source', event.target.value || null)} className={`${fieldClass} border-[var(--line)]`}>
                <option value="">Not set</option>
                {sources.map((source) => <option key={source} value={source}>{source}</option>)}
              </select>
            </Field>
            {reasons ? (
              <Field id={`${id}-reason`} label="Why did it close?" error={shown('closeReason')}>
                <select id={`${id}-reason`} value={draft.closeReason} onChange={(event) => set('closeReason', event.target.value)} onBlur={() => touch('closeReason')} className={`${fieldClass} ${border('closeReason')}`}>
                  <option value="">Pick a reason</option>
                  {reasons.map((reason) => <option key={reason} value={reason}>{reason}</option>)}
                </select>
              </Field>
            ) : null}
          </Section>

          <Section title="Next">
            <Field id={`${id}-next`} label="Next step" hint="Optional">
              <input id={`${id}-next`} maxLength={500} value={draft.nextStep} onChange={(event) => set('nextStep', event.target.value)} placeholder="e.g. Send photos and an offer" className={`${fieldClass} border-[var(--line)]`} />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id={`${id}-owner`} label="Owner" hint="Optional">
                <select id={`${id}-owner`} value={draft.owner} onChange={(event) => set('owner', event.target.value)} className={`${fieldClass} border-[var(--line)]`}>
                  <option value="">No one yet</option>
                  {draft.owner && !owners.some((person) => person.email === draft.owner) ? <option value={draft.owner}>{personName(users, draft.owner)}</option> : null}
                  {owners.map((person) => <option key={person.email} value={person.email}>{person.name}</option>)}
                </select>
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

        <SaveFooter id={id} problems={problems} saving={saving} error={error} saveLabel="Save deal" onCancel={close} />
      </form>
    </CrmDrawer>
  );
}

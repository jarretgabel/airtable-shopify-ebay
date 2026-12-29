import { useId, useMemo, useState } from 'react';
import { CrmDrawer } from '@/components/crm/CrmDrawer';
import { Field, fieldClass, SaveFooter, Section } from '@/components/crm/formParts';
import { useSave } from '@/components/crm/useSave';
import type { FactInput, MarketingFact } from '@/services/app-api/marketing';
import { draftFromFact, EMPTY_FACT, factInput, validateFact, type FactDraft, type FactErrors } from './drafts';

interface FactFormProps {
  /** The fact being edited; none for a new one. */
  fact?: MarketingFact;
  topics: string[]; /** Why it can't be saved right now. */ off?: string; onSave: (input: FactInput) => Promise<void>; onClose: () => void;
}

/** New fact, or the answer Adam gave to one. A new fact is confirmed after it is saved, never in the same step. */
export function FactFormDrawer({ fact, topics, off, onSave, onClose }: FactFormProps) {
  const id = useId();
  const [draft, setDraft] = useState<FactDraft>(fact ? draftFromFact(fact) : EMPTY_FACT);
  const [touched, setTouched] = useState<Partial<Record<keyof FactErrors, boolean>>>({});
  const errors = useMemo(() => validateFact(draft), [draft]);
  const { saving, error, run } = useSave();
  const close = () => { if (!saving) onClose(); };
  const submit = () => {
    setTouched({ topic: true, question: true, answer: true });
    if (!off && !Object.keys(errors).length) void run(() => onSave(factInput(draft)));
  };
  const set = <K extends keyof FactDraft>(key: K, value: FactDraft[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const touch = (key: keyof FactErrors) => setTouched((current) => ({ ...current, [key]: true }));
  const shown = (key: keyof FactErrors) => (touched[key] || (key === 'answer' && draft.confirmed) ? errors[key] : undefined);
  const inputClass = (key: keyof FactErrors) => `${fieldClass} ${shown(key) ? 'border-[var(--chip-danger-border)]' : 'border-[var(--line)]'}`;

  return (
    <CrmDrawer title={fact ? 'Edit fact' : 'New fact'} subtitle={fact ? undefined : 'Something only Adam can answer.'} onClose={close}>
      <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => { event.preventDefault(); submit(); }} noValidate aria-label="Fact">
        <div className="flex min-h-0 flex-1 flex-col gap-7 overflow-y-auto px-5 py-5 sm:px-6">
          <Section title="Question">
            <Field id={`${id}-topic`} label="Topic" error={shown('topic')}>
              <input id={`${id}-topic`} list={`${id}-topics`} maxLength={60} value={draft.topic} onChange={(event) => set('topic', event.target.value)} onBlur={() => touch('topic')} placeholder="e.g. Selling" className={inputClass('topic')} />
              <datalist id={`${id}-topics`}>{topics.map((topic) => <option key={topic} value={topic} />)}</datalist>
            </Field>
            <Field id={`${id}-question`} label="Question for Adam" error={shown('question')}>
              <textarea id={`${id}-question`} rows={3} maxLength={500} value={draft.question} onChange={(event) => set('question', event.target.value)} onBlur={() => touch('question')} className={`${inputClass('question')} resize-y leading-relaxed`} />
            </Field>
          </Section>
          <Section title="Answer">
            <Field id={`${id}-answer`} label="Adam's answer" error={shown('answer')}>
              <textarea id={`${id}-answer`} rows={5} maxLength={2000} value={draft.answer} onChange={(event) => set('answer', event.target.value)} onBlur={() => touch('answer')} placeholder="In Adam's words" className={`${inputClass('answer')} resize-y leading-relaxed`} />
            </Field>
            {fact ? (
              <label className="flex cursor-pointer items-start gap-2.5 text-sm text-[var(--ink)]">
                <input type="checkbox" checked={draft.confirmed} onChange={(event) => set('confirmed', event.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent)]" />
                <span>
                  Adam confirmed this
                  <span className="block text-xs text-[var(--muted)]">Articles can then use it. Your name and today's date are saved with the answer.</span>
                </span>
              </label>
            ) : <p className="m-0 text-xs text-[var(--muted)]">Save it first. Once Adam agrees with the answer, open it again to confirm it.</p>}
          </Section>
        </div>
        <SaveFooter id={id} problems={Object.keys(errors).length} note={off} off={Boolean(off)} saving={saving} error={error} saveLabel="Save fact" onCancel={close} />
      </form>
    </CrmDrawer>
  );
}

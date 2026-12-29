import { useId, useMemo, useState } from 'react';
import { CrmDrawer } from '@/components/crm/CrmDrawer';
import { Field, fieldClass, SaveFooter, Section } from '@/components/crm/formParts';
import { useSave } from '@/components/crm/useSave';
import type { ContentInput, MarketingFact } from '@/services/app-api/marketing';
import { CONTENT_STAGE_LABELS, CONTENT_STAGES } from './contentPlan';
import { contentInput, emptyContent, factsWarning, validateContent, type ContentDraft, type ContentErrors } from './drafts';
import { SITE_LABELS } from './questionBank';

const SITES: ContentDraft['site'][] = ['resolutionav', 'stereobuyers', 'both'];

/** The facts this article leans on, ticked from the facts library. The ones ticked when it opened come first, and rows stay put while ticking. */
function FactPicker({ facts, picked, onChange }: { facts: MarketingFact[]; picked: string[]; onChange: (next: string[]) => void }) {
  const [first] = useState(picked);
  const rows = [...facts.filter((fact) => first.includes(fact.id)), ...facts.filter((fact) => !first.includes(fact.id))];
  if (facts.length === 0) return <p className="m-0 text-sm text-[var(--muted)]">The facts library is empty.</p>;
  return (
    <ul className="m-0 max-h-64 list-none divide-y divide-[var(--line)] overflow-y-auto rounded-lg border border-[var(--line)] p-0">
      {rows.map((fact) => (
        <li key={fact.id}>
          <label className="flex cursor-pointer items-start gap-2.5 px-3 py-2 text-sm text-[var(--ink)] hover:bg-[var(--accent-soft-bg)]">
            <input
              type="checkbox"
              checked={picked.includes(fact.id)}
              onChange={(event) => onChange(event.target.checked ? [...picked, fact.id] : picked.filter((id) => id !== fact.id))}
              className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent)]"
            />
            <span className="min-w-0">
              {fact.question}
              <span className={`block text-xs ${fact.status === 'confirmed' ? 'text-[var(--chip-success-ink)]' : 'text-[var(--chip-warning-ink)]'}`}>{fact.status === 'confirmed' ? 'Confirmed' : 'To confirm'}</span>
            </span>
          </label>
        </li>
      ))}
    </ul>
  );
}

interface ContentFormProps {
  title: string; subtitle?: string; initial?: ContentDraft; facts: MarketingFact[]; /** Why it can't be saved right now. */ off?: string; onSave: (input: ContentInput) => Promise<void>; onClose: () => void;
}

/** New article or Edit article. */
export function ContentFormDrawer({ title, subtitle, initial, facts, off, onSave, onClose }: ContentFormProps) {
  const id = useId();
  const [draft, setDraft] = useState<ContentDraft>(initial ?? emptyContent());
  const [touched, setTouched] = useState<Partial<Record<keyof ContentErrors, boolean>>>({});
  const errors = useMemo(() => validateContent(draft), [draft]);
  const warning = factsWarning(draft, facts);
  const { saving, error, run } = useSave();
  const close = () => { if (!saving) onClose(); };
  const submit = () => {
    setTouched({ title: true, questionIds: true, dueOn: true, draftUrl: true, publishedUrl: true });
    if (!off && !Object.keys(errors).length) void run(() => onSave(contentInput(draft)));
  };
  const set = <K extends keyof ContentDraft>(key: K, value: ContentDraft[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const touch = (key: keyof ContentErrors) => setTouched((current) => ({ ...current, [key]: true }));
  const shown = (key: keyof ContentErrors) => (touched[key] ? errors[key] : undefined);
  const inputClass = (key: keyof ContentErrors) => `${fieldClass} ${shown(key) ? 'border-[var(--chip-danger-border)]' : 'border-[var(--line)]'}`;

  return (
    <CrmDrawer title={title} subtitle={subtitle} onClose={close}>
      <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => { event.preventDefault(); submit(); }} noValidate aria-label="Article">
        <div className="flex min-h-0 flex-1 flex-col gap-7 overflow-y-auto px-5 py-5 sm:px-6">
          <Section title="Article">
            <Field id={`${id}-title`} label="Title" hint="Ask it the way people ask" error={shown('title')}>
              <input id={`${id}-title`} maxLength={200} value={draft.title} onChange={(event) => set('title', event.target.value)} onBlur={() => touch('title')} placeholder='e.g. "How do I sell a vintage turntable?"' className={inputClass('title')} />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id={`${id}-site`} label="Site">
                <select id={`${id}-site`} value={draft.site} onChange={(event) => set('site', event.target.value as ContentDraft['site'])} className={`${fieldClass} border-[var(--line)]`}>
                  {SITES.map((site) => <option key={site} value={site}>{SITE_LABELS[site]}</option>)}
                </select>
              </Field>
              <Field id={`${id}-stage`} label="Stage">
                <select id={`${id}-stage`} value={draft.stage} onChange={(event) => set('stage', event.target.value as ContentDraft['stage'])} className={`${fieldClass} border-[var(--line)]`}>
                  {CONTENT_STAGES.map((stage) => <option key={stage} value={stage}>{CONTENT_STAGE_LABELS[stage]}</option>)}
                </select>
              </Field>
            </div>
            {warning ? <div role="status" className="rounded-lg border border-[var(--chip-warning-border)] bg-[var(--chip-warning-bg)] px-3 py-2 text-xs text-[var(--chip-warning-ink)]">{warning}</div> : null}
            <Field id={`${id}-questions`} label="Answers questions" hint="Ids, e.g. S8, G2" error={shown('questionIds')}>
              <input id={`${id}-questions`} value={draft.questionIds} onChange={(event) => set('questionIds', event.target.value)} onBlur={() => touch('questionIds')} className={inputClass('questionIds')} />
            </Field>
          </Section>
          <Section title="Facts it needs from Adam">
            <FactPicker facts={facts} picked={draft.factIds} onChange={(next) => set('factIds', next)} />
          </Section>
          <Section title="Who and when">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id={`${id}-owner`} label="Writer" hint="Optional">
                <input id={`${id}-owner`} maxLength={200} value={draft.owner} onChange={(event) => set('owner', event.target.value)} placeholder="Who's writing it" className={`${fieldClass} border-[var(--line)]`} />
              </Field>
              <Field id={`${id}-due`} label="Due" hint="Optional" error={shown('dueOn')}>
                <input id={`${id}-due`} type="date" value={draft.dueOn} onChange={(event) => set('dueOn', event.target.value)} onBlur={() => touch('dueOn')} className={inputClass('dueOn')} />
              </Field>
            </div>
          </Section>
          <Section title="Links">
            <Field id={`${id}-draft`} label="Draft" hint="Optional" error={shown('draftUrl')}>
              <input id={`${id}-draft`} type="url" maxLength={500} value={draft.draftUrl} onChange={(event) => set('draftUrl', event.target.value)} onBlur={() => touch('draftUrl')} placeholder="https://" className={inputClass('draftUrl')} />
            </Field>
            <Field id={`${id}-live`} label="Live page" hint="Once it's published" error={shown('publishedUrl')}>
              <input id={`${id}-live`} type="url" maxLength={500} value={draft.publishedUrl} onChange={(event) => set('publishedUrl', event.target.value)} onBlur={() => touch('publishedUrl')} placeholder="https://" className={inputClass('publishedUrl')} />
            </Field>
          </Section>
          <Section title="Notes">
            <textarea aria-label="Notes" rows={4} maxLength={2000} value={draft.notes} onChange={(event) => set('notes', event.target.value)} placeholder="Angle, sources, what Adam said…" className={`${fieldClass} resize-y border-[var(--line)] leading-relaxed`} />
          </Section>
        </div>
        <SaveFooter id={id} problems={Object.keys(errors).length} note={off} off={Boolean(off)} saving={saving} error={error} saveLabel="Save article" onCancel={close} />
      </form>
    </CrmDrawer>
  );
}

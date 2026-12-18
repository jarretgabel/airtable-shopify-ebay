import { useId, useMemo, useState } from 'react';
import { CrmDrawer } from '@/components/crm/CrmDrawer';
import { Field, fieldClass, SaveOffFooter, Section } from '@/components/crm/formParts';
import { CONTENT_STAGE_LABELS, CONTENT_STAGES, emptyContent, validateContent, type ContentDraft } from './contentPlan';
import { SITE_LABELS } from './questionBank';

const SAVE_OFF_NOTE = 'Saving is off in this preview. The database needs a content table first (Jarret).';
const SITES: ContentDraft['site'][] = ['resolutionav', 'stereobuyers', 'both'];

/** New article or Edit article. Save is off until the content table exists. */
export function ContentForm({ initial, onCancel }: { initial?: ContentDraft; onCancel: () => void }) {
  const id = useId();
  const [draft, setDraft] = useState<ContentDraft>(initial ?? emptyContent());
  const [touched, setTouched] = useState(false);
  const errors = useMemo(() => validateContent(draft), [draft]);
  const set = <K extends keyof ContentDraft>(key: K, value: ContentDraft[K]) => setDraft((current) => ({ ...current, [key]: value }));

  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => event.preventDefault()} noValidate aria-label="Article">
      <div className="flex min-h-0 flex-1 flex-col gap-7 overflow-y-auto px-5 py-5 sm:px-6">
        <Section title="Article">
          <Field id={`${id}-title`} label="Title" hint="Ask it the way people ask" error={touched && !draft.title.trim() ? 'Add a title.' : undefined}>
            <input id={`${id}-title`} value={draft.title} onChange={(event) => set('title', event.target.value)} onBlur={() => setTouched(true)} placeholder='e.g. "How do I sell a vintage turntable?"' className={`${fieldClass} ${touched && !draft.title.trim() ? 'border-[var(--chip-danger-border)]' : 'border-[var(--line)]'}`} />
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
          <Field id={`${id}-questions`} label="Answers questions" hint="Ids, e.g. S8, G2">
            <input id={`${id}-questions`} value={draft.questionIds} onChange={(event) => set('questionIds', event.target.value)} className={`${fieldClass} border-[var(--line)]`} />
          </Field>
        </Section>
        <Section title="Who and when">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id={`${id}-owner`} label="Writer" hint="Optional">
              <input id={`${id}-owner`} value={draft.owner} onChange={(event) => set('owner', event.target.value)} placeholder="Who's writing it" className={`${fieldClass} border-[var(--line)]`} />
            </Field>
            <Field id={`${id}-due`} label="Due" hint="Optional">
              <input id={`${id}-due`} type="date" value={draft.dueOn} onChange={(event) => set('dueOn', event.target.value)} className={`${fieldClass} border-[var(--line)]`} />
            </Field>
          </div>
        </Section>
        <Section title="Notes">
          <textarea aria-label="Notes" rows={4} maxLength={2000} value={draft.notes} onChange={(event) => set('notes', event.target.value)} placeholder="Angle, sources, what Adam said…" className={`${fieldClass} resize-y border-[var(--line)] leading-relaxed`} />
        </Section>
      </div>
      <SaveOffFooter id={id} problems={errors.length} note={SAVE_OFF_NOTE} saveLabel="Save article" onCancel={onCancel} />
    </form>
  );
}

export function ContentFormDrawer({ title, subtitle, initial, onClose }: { title: string; subtitle?: string; initial?: ContentDraft; onClose: () => void }) {
  return (
    <CrmDrawer title={title} subtitle={subtitle} onClose={onClose}>
      <ContentForm initial={initial} onCancel={onClose} />
    </CrmDrawer>
  );
}

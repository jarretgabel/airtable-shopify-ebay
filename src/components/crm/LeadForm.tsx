import { useId, useState, type ReactNode } from 'react';
import type { CrmHandLeadInput } from '@/services/app-api/crm';
import { CrmDrawer } from './CrmDrawer';
import { Field, fieldClass, SaveFooter, Section } from './formParts';
import { draftFromHandLead, emptyLead, handLeadInput, handLeadSources, validateLead, type LeadDraft } from './leadDraft';
import { gearSummary, leadName, sameSeller, type CrmLead } from './leads';
import { useCrmLists } from './useCrmLists';
import { useSave } from './useSave';

/** Add a lead by hand (#67), or correct one with `editing`. */
export function LeadFormDrawer({ leads, editing, onSave, onOpenLead, onClose }: {
  leads: CrmLead[]; editing?: CrmLead; onSave: (input: CrmHandLeadInput) => Promise<void>; onOpenLead: (id: string) => void; onClose: () => void;
}) {
  const title = editing ? 'Edit lead' : 'Add a lead';
  const id = useId();
  const [draft, setDraft] = useState<LeadDraft>(() => (editing ? draftFromHandLead(editing) : emptyLead()));
  const [touched, setTouched] = useState<Partial<Record<keyof LeadDraft, boolean>>>({});
  const errors = validateLead(draft);
  const { saving, error, run } = useSave();
  const sources = handLeadSources(useCrmLists().source, draft.source);
  const already = sameSeller({ id: editing?.id ?? '', email: draft.email, phone: draft.phone }, leads);
  const close = () => { if (!saving) onClose(); };
  const submit = () => {
    setTouched({ name: true, phone: true, email: true, zip: true, title: true, source: true });
    if (!Object.keys(errors).length) void run(() => onSave(handLeadInput(draft)));
  };
  const shown = (key: keyof LeadDraft) => (touched[key] ? errors[key] : undefined);
  const props = (key: keyof LeadDraft) => ({
    id: `${id}-${key}`,
    value: draft[key],
    onChange: (event: { target: { value: string } }) => setDraft((current) => ({ ...current, [key]: event.target.value })),
    onBlur: () => setTouched((current) => ({ ...current, [key]: true })),
    className: `${fieldClass} ${shown(key) ? 'border-[var(--chip-danger-border)]' : 'border-[var(--line)]'}`,
  });
  const field = (key: keyof LeadDraft, label: string, control: ReactNode, hint?: string) => <Field id={`${id}-${key}`} label={label} hint={hint} error={shown(key)}>{control}</Field>;

  return (
    <CrmDrawer title={title} subtitle={editing ? leadName(editing) : 'For people who phone, email or walk in.'} onClose={close}>
      <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => { event.preventDefault(); submit(); }} noValidate aria-label={title}>
        <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-5 py-5 sm:px-6">
          <Section title="Who">
            {field('name', 'Name', <input {...props('name')} autoComplete="off" />)}
            {field('phone', 'Phone', <input {...props('phone')} type="tel" autoComplete="off" />)}
            {field('email', 'Email', <input {...props('email')} type="email" autoComplete="off" />)}
            {field('zip', 'ZIP code', <input {...props('zip')} inputMode="numeric" autoComplete="off" />, 'Optional')}
            {already.length ? (
              <div className="rounded-lg border border-[var(--chip-warning-border)] bg-[var(--chip-warning-bg)] px-3 py-2.5 text-sm text-[var(--chip-warning-ink)]">
                <p className="m-0">This person already has an open lead.</p>
                <button type="button" onClick={() => onOpenLead(already[0].id)} className="mt-1 text-left font-semibold underline underline-offset-2">Open {leadName(already[0])}: {gearSummary(already[0])}</button>
              </div>
            ) : null}
          </Section>
          <Section title="What">
            {field('title', 'What they have', <input {...props('title')} placeholder="e.g. McIntosh MC275 and speakers" />)}
            {field('source', 'How they reached us', (
              <select {...props('source')}>
                <option value="">Pick one</option>
                {sources.map((source) => <option key={source} value={source}>{source}</option>)}
              </select>
            ))}
          </Section>
        </div>
        <SaveFooter id={id} problems={Object.keys(errors).length} saving={saving} error={error} saveLabel="Save lead" onCancel={close} />
      </form>
    </CrmDrawer>
  );
}

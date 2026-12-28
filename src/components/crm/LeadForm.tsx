import { useId, useState, type ReactNode } from 'react';
import { CrmDrawer } from './CrmDrawer';
import { Field, fieldClass, SaveOffFooter, Section } from './formParts';
import { emptyLead, HAND_LEAD_SOURCES, validateLead, type LeadDraft } from './leadDraft';
import { gearSummary, leadName, sameSeller, type CrmLead } from './leads';

/** Add a lead by hand (#67). Save is off until the app has a leads table. */
export function LeadFormDrawer({ leads, onOpenLead, onClose }: { leads: CrmLead[]; onOpenLead: (id: string) => void; onClose: () => void }) {
  const id = useId();
  const [draft, setDraft] = useState<LeadDraft>(emptyLead);
  const [touched, setTouched] = useState<Partial<Record<keyof LeadDraft, boolean>>>({});
  const errors = validateLead(draft);
  const already = sameSeller({ id: '', email: draft.email, phone: draft.phone }, leads);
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
    <CrmDrawer title="Add a lead" subtitle="For people who phone, email or walk in." onClose={onClose}>
      <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => event.preventDefault()} noValidate aria-label="Add a lead">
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
                {HAND_LEAD_SOURCES.map((source) => <option key={source} value={source}>{source}</option>)}
              </select>
            ))}
          </Section>
        </div>
        <SaveOffFooter id={id} problems={Object.keys(errors).length} note="Saving is off in this preview. The database needs a leads table first." saveLabel="Save lead" onCancel={onClose} />
      </form>
    </CrmDrawer>
  );
}

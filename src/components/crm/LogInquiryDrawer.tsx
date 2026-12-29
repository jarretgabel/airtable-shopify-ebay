import { useId, useMemo, useState } from 'react';
import type { CrmInquiryInput } from '@/services/app-api/crm';
import { CrmDrawer } from './CrmDrawer';
import { formatPhone } from './contactProfile';
import { Field, fieldClass, SaveFooter } from './formParts';
import { CHANNEL_LABELS, EMPTY_INQUIRY, INQUIRY_CHANNELS, inquiryInput, validateInquiry, type InquiryChannel, type InquiryDraft, type InquiryErrors } from './inbox';
import { useSave } from './useSave';

/** A question taken by phone, in person or from somewhere not connected yet. */
export function LogInquiryDrawer({ onSave, onClose }: { onSave: (input: CrmInquiryInput) => Promise<void>; onClose: () => void }) {
  const id = useId();
  const [draft, setDraft] = useState<InquiryDraft>(EMPTY_INQUIRY);
  const [touched, setTouched] = useState<Partial<Record<keyof InquiryErrors, boolean>>>({});
  const errors = useMemo(() => validateInquiry(draft), [draft]);
  const problems = Object.keys(errors).length;
  const { saving, error, run } = useSave();
  const close = () => { if (!saving) onClose(); };
  const submit = () => {
    setTouched({ from: true, fromEmail: true, fromPhone: true, message: true });
    if (!problems) void run(() => onSave(inquiryInput(draft)));
  };
  const set = <K extends keyof InquiryDraft>(key: K, value: InquiryDraft[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const touch = (key: keyof InquiryErrors) => setTouched((current) => ({ ...current, [key]: true }));
  const shown = (key: keyof InquiryErrors) => (touched[key] ? errors[key] : undefined);
  const border = (key: keyof InquiryErrors) => (shown(key) ? 'border-[var(--chip-danger-border)]' : 'border-[var(--line)]');

  return (
    <CrmDrawer title="Log a question" subtitle="Taken by phone, in person or somewhere not connected yet." onClose={close}>
      <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => { event.preventDefault(); submit(); }} noValidate aria-label="Question">
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-5 sm:px-6">
          <Field id={`${id}-channel`} label="Came in by">
            <select id={`${id}-channel`} value={draft.channel} onChange={(event) => set('channel', event.target.value as InquiryChannel)} className={`${fieldClass} border-[var(--line)]`}>
              {INQUIRY_CHANNELS.map((key) => <option key={key} value={key}>{CHANNEL_LABELS[key]}</option>)}
            </select>
          </Field>
          <Field id={`${id}-name`} label="Their name" error={shown('from')}>
            <input id={`${id}-name`} value={draft.fromName} onChange={(event) => set('fromName', event.target.value)} onBlur={() => touch('from')} className={`${fieldClass} ${border('from')}`} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id={`${id}-email`} label="Email" hint="Optional" error={shown('fromEmail')}>
              <input id={`${id}-email`} type="email" value={draft.fromEmail} onChange={(event) => set('fromEmail', event.target.value)} onBlur={() => { touch('fromEmail'); touch('from'); }} className={`${fieldClass} ${border('fromEmail')}`} />
            </Field>
            <Field id={`${id}-phone`} label="Phone" hint="Optional" error={shown('fromPhone')}>
              <input id={`${id}-phone`} type="tel" value={draft.fromPhone} onChange={(event) => set('fromPhone', event.target.value)} onBlur={() => { touch('fromPhone'); touch('from'); set('fromPhone', formatPhone(draft.fromPhone)); }} className={`${fieldClass} ${border('fromPhone')}`} />
            </Field>
          </div>
          <Field id={`${id}-subject`} label="About" hint="Optional">
            <input id={`${id}-subject`} value={draft.subject} onChange={(event) => set('subject', event.target.value)} placeholder="e.g. Is the Marantz 2270 still available?" className={`${fieldClass} border-[var(--line)]`} />
          </Field>
          <Field id={`${id}-message`} label="What they asked" error={shown('message')}>
            <textarea id={`${id}-message`} rows={5} maxLength={2000} value={draft.message} onChange={(event) => set('message', event.target.value)} onBlur={() => touch('message')} className={`${fieldClass} resize-y leading-relaxed ${border('message')}`} />
          </Field>
        </div>
        <SaveFooter id={id} problems={problems} saving={saving} error={error} saveLabel="Save question" onCancel={close} />
      </form>
    </CrmDrawer>
  );
}

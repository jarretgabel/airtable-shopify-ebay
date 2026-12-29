import { useId, useMemo, useState } from 'react';
import { CrmDrawer } from './CrmDrawer';
import { Field, fieldClass, SaveFooter } from './formParts';
import { REPLY_CATEGORIES, REPLY_CATEGORY_LABELS, validateReply, type ReplyCategory, type ReplyDraft, type ReplyErrors, type SavedReply } from './savedReplies';
import { useSave } from './useSave';

/** New reply or Edit reply. */
export function ReplyFormDrawer({ title, initial, off, onSave, onClose }: {
  title: string; initial?: SavedReply; /** Why it can't be saved right now. */ off?: string; onSave: (input: ReplyDraft) => Promise<void>; onClose: () => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState<ReplyDraft>(() => ({ title: initial?.title ?? '', category: initial?.category ?? 'general', subject: initial?.subject ?? '', body: initial?.body ?? '' }));
  const [touched, setTouched] = useState<Partial<Record<keyof ReplyErrors, boolean>>>({});
  const errors = useMemo(() => validateReply(draft), [draft]);
  const problems = Object.keys(errors).length;
  const { saving, error, run } = useSave();
  const close = () => { if (!saving) onClose(); };
  const submit = () => {
    setTouched({ title: true, body: true });
    if (!off && !problems) void run(() => onSave(draft));
  };
  const set = <K extends keyof ReplyDraft>(key: K, value: ReplyDraft[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const shown = (key: keyof ReplyErrors) => (touched[key] ? errors[key] : undefined);
  const border = (key: keyof ReplyErrors) => (shown(key) ? 'border-[var(--chip-danger-border)]' : 'border-[var(--line)]');

  return (
    <CrmDrawer title={title} subtitle={initial ? 'Editing reply' : 'A reply the team can reuse.'} onClose={close}>
      <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => { event.preventDefault(); submit(); }} noValidate aria-label="Saved reply">
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-5 sm:px-6">
          <Field id={`${id}-title`} label="Name" error={shown('title')}>
            <input id={`${id}-title`} value={draft.title} maxLength={140} onChange={(event) => set('title', event.target.value)} onBlur={() => setTouched((t) => ({ ...t, title: true }))} className={`${fieldClass} ${border('title')}`} />
          </Field>
          <Field id={`${id}-cat`} label="Category">
            <select id={`${id}-cat`} value={draft.category} onChange={(event) => set('category', event.target.value as ReplyCategory)} className={`${fieldClass} border-[var(--line)]`}>
              {REPLY_CATEGORIES.map((key) => <option key={key} value={key}>{REPLY_CATEGORY_LABELS[key]}</option>)}
            </select>
          </Field>
          <Field id={`${id}-subject`} label="Subject">
            <input id={`${id}-subject`} value={draft.subject} maxLength={300} onChange={(event) => set('subject', event.target.value)} className={`${fieldClass} border-[var(--line)]`} />
          </Field>
          <Field id={`${id}-body`} label="Reply" hint="Use {first_name}, {item}, {my_name}" error={shown('body')}>
            <textarea id={`${id}-body`} rows={12} value={draft.body} onChange={(event) => set('body', event.target.value)} onBlur={() => setTouched((t) => ({ ...t, body: true }))} className={`${fieldClass} resize-y leading-relaxed ${border('body')}`} />
          </Field>
        </div>
        <SaveFooter id={id} problems={problems} note={off} off={Boolean(off)} saving={saving} error={error} saveLabel="Save reply" onCancel={close} />
      </form>
    </CrmDrawer>
  );
}

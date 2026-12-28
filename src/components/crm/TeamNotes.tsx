import { useId, useMemo, useState } from 'react';
import type { CrmRecordInteraction } from '@/services/app-api/crm';
import { useAuthStore } from '@/stores/auth/authStore';
import { ACTIVITY_TEXT_LIMIT } from './activityForm';
import { formatDay } from './contactDirectory';
import { CrmDrawer } from './CrmDrawer';
import { Field, fieldClass, SaveFooter, SaveOffFooter, Section } from './formParts';
import { LeadCard } from './leadParts';
import { emptyNote, mentionable, personName, sortNotes, validateNote, type NoteDraft } from './noteDraft';
import type { Extra } from './useRecordExtras';
import { useSave } from './useSave';

/** Notes the team left for each other on a lead or deal (#68). Important ones stay on top. */
export function TeamNotesCard({ notes, onAdd }: { notes: Extra<CrmRecordInteraction>; onAdd: () => void }) {
  const users = useAuthStore((state) => state.users);
  const shown = useMemo(() => sortNotes(notes?.rows ?? []), [notes]);
  return (
    <LeadCard title={shown.length ? `Team notes (${shown.length})` : 'Team notes'} aside={<button type="button" onClick={onAdd} className="text-xs font-semibold text-[var(--accent)] hover:underline">+ Add note</button>}>
      {notes === undefined ? <p className="m-0 text-sm text-[var(--muted)]">Loading notes…</p>
        : notes === null ? <p className="m-0 text-sm text-[var(--muted)]">Notes could not load. Reload the page to try again.</p>
          : shown.length === 0 ? <p className="m-0 text-sm text-[var(--muted)]">No team notes yet. Customers never see these.</p>
            : (
              <ul className="m-0 list-none space-y-3 p-0">
                {shown.map((note) => (
                  <li key={note.id} className={`rounded-xl border px-4 py-3 ${note.important ? 'border-[var(--chip-warning-border)] bg-[var(--chip-warning-bg)]' : 'border-[var(--line)] bg-[var(--bg)]'}`}>
                    {note.important ? <p className="m-0 mb-1 text-[0.7rem] font-bold uppercase tracking-[0.14em] text-[var(--chip-warning-ink)]">Important</p> : null}
                    <p className="m-0 whitespace-pre-line text-sm leading-relaxed text-[var(--ink)] [overflow-wrap:anywhere]">{note.summary}</p>
                    <p className="m-0 mt-1.5 text-xs text-[var(--muted)]">
                      {[note.createdBy ? personName(users, note.createdBy) : null, formatDay(note.occurredAt), note.mentions.length ? `For ${note.mentions.map((email) => personName(users, email)).join(', ')}` : null].filter(Boolean).join(' · ')}
                    </p>
                  </li>
                ))}
              </ul>
            )}
    </LeadCard>
  );
}

const toggleClass = (on: boolean) => `rounded-full border px-3 py-1.5 text-sm font-semibold transition ${on ? 'border-[var(--accent)] bg-[var(--accent-soft-bg)] text-[var(--accent)]' : 'border-[var(--line)] text-[var(--ink)] hover:border-[var(--accent)]'}`;

/** Write a team note. Without `onSave` (deals, until they have a table) it is a preview. */
export function TeamNoteDrawer({ name, onSave, onClose }: { name: string; onSave?: (note: { summary: string; important: boolean; mentions: string[] }) => Promise<void>; onClose: () => void }) {
  const id = useId();
  const users = useAuthStore((state) => state.users);
  const currentUserId = useAuthStore((state) => state.currentUserId);
  const team = useMemo(() => mentionable(users, currentUserId), [users, currentUserId]);
  const [draft, setDraft] = useState<NoteDraft>(emptyNote);
  const [touched, setTouched] = useState(false);
  const { saving, error, run } = useSave();
  const close = () => { if (!saving) onClose(); };
  const errors = validateNote(draft);
  const submit = () => {
    setTouched(true);
    if (onSave && !errors.text) void run(() => onSave({ summary: draft.text.trim(), important: draft.important, mentions: draft.mentions }));
  };
  const shown = touched ? errors.text : undefined;
  const toggle = (email: string) => setDraft((current) => ({
    ...current, mentions: current.mentions.includes(email) ? current.mentions.filter((item) => item !== email) : [...current.mentions, email],
  }));

  return (
    <CrmDrawer title="Team note" subtitle={name} onClose={close}>
      <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => { event.preventDefault(); submit(); }} noValidate aria-label="Team note">
        <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-5 py-5 sm:px-6">
          <Field id={`${id}-text`} label="Note" hint={`${draft.text.trim().length.toLocaleString('en-US')} / ${ACTIVITY_TEXT_LIMIT.toLocaleString('en-US')}`} error={shown}>
            <textarea id={`${id}-text`} rows={5} value={draft.text} onChange={(event) => setDraft((current) => ({ ...current, text: event.target.value }))} onBlur={() => setTouched(true)} placeholder="e.g. Check the serial number before we quote." className={`${fieldClass} ${shown ? 'border-[var(--chip-danger-border)]' : 'border-[var(--line)]'} resize-y leading-relaxed`} />
            <p className="m-0 mt-1.5 text-xs text-[var(--muted)]">Only the team sees this.</p>
          </Field>
          <Section title="Who is it for?">
            {team.length ? (
              <div className="flex flex-wrap gap-2">
                {team.map((person) => {
                  const on = draft.mentions.includes(person.email);
                  return <button key={person.email} type="button" aria-pressed={on} onClick={() => toggle(person.email)} className={toggleClass(on)}>@{person.name}</button>;
                })}
              </div>
            ) : <p className="m-0 text-sm text-[var(--muted)]">No teammates to pick from.</p>}
          </Section>
          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-4">
            <span>
              <span className="block text-sm font-semibold text-[var(--ink)]">Important</span>
              <span className="block text-xs text-[var(--muted)]">Stays at the top of the notes.</span>
            </span>
            <input type="checkbox" aria-label="Important" checked={draft.important} onChange={(event) => setDraft((current) => ({ ...current, important: event.target.checked }))} className="h-5 w-5 shrink-0 accent-[var(--accent)]" />
          </label>
        </div>
        {onSave
          ? <SaveFooter id={id} problems={Object.keys(errors).length} saving={saving} error={error} saveLabel="Save note" onCancel={close} />
          : <SaveOffFooter id={id} problems={Object.keys(errors).length} note="Saving is off in this preview. The database needs a deals table first." saveLabel="Save note" onCancel={onClose} />}
      </form>
    </CrmDrawer>
  );
}

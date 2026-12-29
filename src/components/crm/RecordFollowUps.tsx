import { useId, useMemo, useState } from 'react';
import type { CrmNewFollowUp, CrmRecordFollowUp } from '@/services/app-api/crm';
import { useAuthStore } from '@/stores/auth/authStore';
import { CrmDrawer } from './CrmDrawer';
import { followUpInput, newFollowUpDraft, validateFollowUp, type FollowUpDraft } from './followUpDraft';
import { daysLate, dueLabel } from './followUpList';
import { Field, fieldClass, SaveFooter } from './formParts';
import { LeadCard } from './leadParts';
import { mentionable, personName } from './noteDraft';
import { useFollowUpDone } from './useFollowUpDone';
import type { Extra } from './useRecordExtras';
import { useSave } from './useSave';

const quiet = (message: string) => <p className="m-0 text-sm text-[var(--muted)]">{message}</p>;

/** Open reminders on a lead or deal (#105), soonest first, each with one click to mark it done. */
export function FollowUpsCard({ followUps, onAdd, onDone }: { followUps: Extra<CrmRecordFollowUp>; onAdd: () => void; onDone: (id: string) => void }) {
  const users = useAuthStore((state) => state.users);
  const done = useFollowUpDone(onDone);
  const now = new Date();
  const rows = followUps?.rows ?? [];
  return (
    <LeadCard
      title={rows.length ? `Follow-ups (${rows.length})` : 'Follow-ups'}
      aside={followUps?.ready ? <button type="button" onClick={onAdd} className="whitespace-nowrap text-xs font-semibold text-[var(--accent)] hover:underline">+ Add follow-up</button> : null}
    >
      {followUps === undefined ? quiet('Loading follow-ups…')
        : followUps === null ? quiet('Follow-ups could not load. Reload the page to try again.')
          : !followUps.ready ? quiet('Not set up yet.')
            : rows.length === 0 ? quiet('None set.') : (
              <ul className="m-0 list-none space-y-4 p-0">
                {rows.map((row) => {
                  const label = dueLabel(row.dueAt, now);
                  const what = row.note ?? 'No note';
                  return (
                    <li key={row.id} className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className={`m-0 text-xs font-semibold ${daysLate(row.dueAt, now) > 0 ? 'text-[var(--chip-danger-ink)]' : 'text-[var(--accent)]'}`}>{label}</p>
                        <p className="m-0 mt-0.5 whitespace-pre-line text-sm leading-relaxed text-[var(--ink)] [overflow-wrap:anywhere]">{what}</p>
                        {row.owner ? <p className="m-0 mt-0.5 text-xs text-[var(--muted)]">For {personName(users, row.owner)}</p> : null}
                      </div>
                      <button
                        type="button"
                        onClick={() => done.mark(row, label)}
                        disabled={done.savingId !== null}
                        aria-label={`Mark done: ${what}`}
                        className="shrink-0 rounded-lg border border-[var(--accent)] px-3 py-1.5 text-sm font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft-bg)] disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        {done.savingId === row.id ? 'Saving…' : 'Done'}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
      {done.error ? <p role="alert" className="m-0 mt-3 text-sm text-[var(--chip-danger-ink)]">{done.error}</p> : null}
    </LeadCard>
  );
}

/** Set a reminder on a lead or deal. `owner` is who it starts with; without one, it's the person adding it. */
export function FollowUpDrawer({ name, owner, onSave, onClose }: { name: string; owner?: string | null; onSave: (followUp: CrmNewFollowUp) => Promise<void>; onClose: () => void }) {
  const id = useId();
  const users = useAuthStore((state) => state.users);
  const currentUserId = useAuthStore((state) => state.currentUserId);
  const team = useMemo(() => mentionable(users, null), [users]);
  const [draft, setDraft] = useState<FollowUpDraft>(() => newFollowUpDraft(owner || users.find((user) => user.id === currentUserId)?.email || ''));
  const [touched, setTouched] = useState(false);
  const { saving, error, run } = useSave();
  const close = () => { if (!saving) onClose(); };
  const errors = validateFollowUp(draft);
  const shown = touched ? errors : {};
  const set = (next: Partial<FollowUpDraft>) => setDraft((current) => ({ ...current, ...next }));
  const submit = () => {
    setTouched(true);
    if (Object.keys(errors).length === 0) void run(() => onSave(followUpInput(draft)));
  };
  const border = (problem?: string) => (problem ? 'border-[var(--chip-danger-border)]' : 'border-[var(--line)]');

  return (
    <CrmDrawer title="Add follow-up" subtitle={name} onClose={close}>
      <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => { event.preventDefault(); submit(); }} noValidate aria-label="Add follow-up">
        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 py-5 sm:px-6">
          <Field id={`${id}-note`} label="Follow up on" error={shown.note}>
            <textarea id={`${id}-note`} rows={3} value={draft.note} onChange={(event) => set({ note: event.target.value })} placeholder="e.g. Call back about the offer" className={`${fieldClass} ${border(shown.note)} resize-y leading-relaxed`} />
          </Field>
          <Field id={`${id}-day`} label="Due" error={shown.day}>
            <input id={`${id}-day`} type="date" value={draft.day} onChange={(event) => set({ day: event.target.value })} className={`${fieldClass} ${border(shown.day)}`} />
          </Field>
          <Field id={`${id}-owner`} label="Who" hint="Optional">
            <select id={`${id}-owner`} value={draft.owner} onChange={(event) => set({ owner: event.target.value })} className={`${fieldClass} border-[var(--line)]`}>
              <option value="">No one yet</option>
              {draft.owner && !team.some((person) => person.email === draft.owner) ? <option value={draft.owner}>{personName(users, draft.owner)}</option> : null}
              {team.map((person) => <option key={person.email} value={person.email}>{person.name}</option>)}
            </select>
          </Field>
          <p className="m-0 text-xs text-[var(--muted)]">Shows on Follow-ups and the calendar, and on My day once it's due.</p>
        </div>
        <SaveFooter id={id} problems={Object.keys(errors).length} saving={saving} error={error} saveLabel="Save follow-up" onCancel={close} />
      </form>
    </CrmDrawer>
  );
}

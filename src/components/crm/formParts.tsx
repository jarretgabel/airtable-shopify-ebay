import { useEffect, useState, type ReactNode } from 'react';
import { crmAppApi } from '@/services/app-api';
import type { CrmContactRow } from '@/services/app-api/crm';
import { displayName } from './contactDirectory';

/** Form pieces shared by every CRM and Marketing form, so they look and behave the same. */
export const fieldClass = 'w-full rounded-lg border bg-[var(--bg)] px-3 py-2 text-sm text-[var(--ink)] outline-none transition placeholder:text-[var(--muted)] focus:border-[var(--accent)]';

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="m-0 min-w-0 border-0 p-0">
      <legend data-own-color className="mb-3 p-0 text-[0.72rem] font-bold uppercase tracking-[0.16em] text-[var(--heading-ink)]">{title}</legend>
      <div className="space-y-3">{children}</div>
    </fieldset>
  );
}

export function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1.5 flex items-baseline justify-between gap-2 text-xs font-semibold text-[var(--ink)]">
        <span>{label}</span>
        {hint ? <span className="font-normal text-[var(--muted)]">{hint}</span> : null}
      </label>
      {children}
      {error ? <p className="m-0 mt-1 text-xs text-[var(--chip-danger-ink)]">{error}</p> : null}
    </div>
  );
}

/** Who the deal is with: type to search the contacts the app already has. */
export function ContactPicker({ id, draft, invalid, looseNote = 'Pick one from the list, or make the contact first.', onPick, onType, onBlur }: {
  id: string;
  draft: { contactId: string | null; contactLabel: string };
  invalid: boolean;
  /** What happens with a name that isn't a contact. */
  looseNote?: string;
  onPick: (contact: CrmContactRow) => void;
  onType: (text: string) => void;
  onBlur: () => void;
}) {
  const [matches, setMatches] = useState<CrmContactRow[]>([]);
  const [open, setOpen] = useState(false);
  const text = draft.contactLabel;

  useEffect(() => {
    const term = text.trim();
    if (!open || term.length < 2 || draft.contactId) { setMatches([]); return; }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      crmAppApi.listCrmContacts(term, 6).then((rows) => { if (!cancelled) setMatches(rows); }).catch(() => { if (!cancelled) setMatches([]); });
    }, 200);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [text, open, draft.contactId]);

  return (
    <div>
      <input
        id={id}
        value={text}
        onChange={(event) => { onType(event.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onBlur={() => { window.setTimeout(() => setOpen(false), 150); onBlur(); }}
        placeholder="Search by name or email"
        autoComplete="off"
        className={`${fieldClass} ${invalid ? 'border-[var(--chip-danger-border)]' : 'border-[var(--line)]'}`}
      />
      {draft.contactId ? (
        <p className="m-0 mt-1 text-xs text-[var(--chip-success-ink)]">Linked to a contact.</p>
      ) : text.trim() ? (
        <p className="m-0 mt-1 text-xs text-[var(--muted)]">Not a saved contact yet. {looseNote}</p>
      ) : null}
      {open && matches.length > 0 ? (
        <ul className="m-0 mt-1 list-none overflow-hidden rounded-lg border border-[var(--line)] bg-[var(--panel)] p-0" role="listbox" aria-label="Matching contacts">
          {matches.map((contact) => (
            <li key={contact.id}>
              <button
                type="button"
                role="option"
                aria-selected="false"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => { onPick(contact); setOpen(false); }}
                className="block w-full px-3 py-1.5 text-left text-sm text-[var(--ink)] hover:bg-[var(--accent-soft-bg)]"
              >
                <span className="font-semibold">{displayName(contact)}</span>
                {contact.name ? <span className="ml-2 text-xs text-[var(--muted)]">{contact.email}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** Why a form can't save: its list is still loading, or there is no table yet. Undefined when it can. */
export function saveOff(loaded: boolean, ready: boolean, table: string): string | undefined {
  if (!loaded) return 'Still loading.';
  return ready ? undefined : `Saving is off until the database has a ${table} table.`;
}

interface FooterProps { id: string; problems: number; saveLabel: string; onCancel: () => void }

/** The bottom bar of a form: what's left to finish, what went wrong, Cancel and Save. */
export function SaveFooter({ id, problems, note, saveLabel, saving = false, error, off = false, onCancel }: FooterProps & { note?: string; saving?: boolean; error?: string | null; off?: boolean }) {
  return (
    <div className="border-t border-[var(--line)] px-5 py-4 sm:px-6">
      <p id={`${id}-save-note`} className="m-0 mb-3 flex items-center gap-2 text-xs text-[var(--muted)]">
        <span className={`inline-block h-2 w-2 shrink-0 rounded-full ${problems === 0 ? 'bg-[var(--chip-success-ink)]' : 'bg-[var(--chip-warning-ink)]'}`} aria-hidden="true" />
        <span>{problems === 0 ? 'Ready to save.' : `${problems} thing${problems === 1 ? '' : 's'} to finish.`}{note ? ` ${note}` : ''}</span>
      </p>
      {error ? <p role="alert" className="m-0 mb-3 text-xs text-[var(--chip-danger-ink)]">{error}</p> : null}
      <div className="flex gap-2">
        <button type="button" onClick={onCancel} disabled={saving} className="inline-flex flex-1 items-center justify-center rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm font-semibold text-[var(--ink)] hover:border-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-45">Cancel</button>
        <button type="submit" disabled={off || saving} aria-describedby={`${id}-save-note`} className="inline-flex flex-1 items-center justify-center rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-ink)] disabled:cursor-not-allowed disabled:opacity-45">{saving ? 'Saving…' : saveLabel}</button>
      </div>
    </div>
  );
}

/** The same bar while saving is off, with the reason. */
export function SaveOffFooter(props: FooterProps & { note: string }) {
  return <SaveFooter {...props} off />;
}

import { useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import { CrmDrawer } from './CrmDrawer';
import {
  EMPTY_PROFILE,
  PROFILE_TYPE_LABELS,
  PROFILE_TYPES,
  formatPhone,
  validateProfile,
  type ContactProfileDraft,
  type ProfileType,
} from './contactProfile';

const SAVE_OFF_NOTE = 'Saving is off in this preview. The database needs the new profile fields first.';

const inputClass = 'w-full rounded-lg border bg-[var(--bg)] px-3 py-2 text-sm text-[var(--ink)] outline-none transition placeholder:text-[var(--muted)] focus:border-[var(--accent)]';

function Field({ label, hint, error, children, htmlFor }: { label: string; hint?: string; error?: string; children: ReactNode; htmlFor: string }) {
  return (
    <div className="min-w-0">
      <label htmlFor={htmlFor} className="mb-1.5 flex items-baseline justify-between gap-2 text-xs font-semibold text-[var(--ink)]">
        <span>{label}</span>
        {hint ? <span className="font-normal text-[var(--muted)]">{hint}</span> : null}
      </label>
      {children}
      {error ? <p className="m-0 mt-1 text-xs text-[var(--chip-danger-ink)]">{error}</p> : null}
    </div>
  );
}

/**
 * Signal Path CRM: the full contact profile form. Fills in from what the app knows and checks the rules,
 * but cannot save until the new `contacts` columns exist (proposed migration 0025).
 */
export function ContactProfileForm({ initial = EMPTY_PROFILE, onCancel }: { initial?: ContactProfileDraft; onCancel: () => void }) {
  const id = useId();
  const [draft, setDraft] = useState<ContactProfileDraft>(initial);
  const [touched, setTouched] = useState<Partial<Record<keyof ContactProfileDraft, boolean>>>({});
  const errors = useMemo(() => validateProfile(draft), [draft]);
  const problems = Object.keys(errors).length;
  const anyTouched = Object.values(touched).some(Boolean);

  useEffect(() => { setDraft(initial); setTouched({}); }, [initial]);

  const set = <K extends keyof ContactProfileDraft>(key: K, value: ContactProfileDraft[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const touch = (key: keyof ContactProfileDraft) => setTouched((current) => ({ ...current, [key]: true }));
  const shown = (key: keyof ContactProfileDraft) => (touched[key] ? errors[key] : undefined);
  const border = (key: keyof ContactProfileDraft) => (shown(key) ? 'border-[var(--chip-danger-border)]' : 'border-[var(--line)]');

  function toggleType(type: ProfileType) {
    touch('types');
    set('types', draft.types.includes(type) ? draft.types.filter((t) => t !== type) : PROFILE_TYPES.filter((t) => t === type || draft.types.includes(t)));
  }

  function text(key: 'firstName' | 'lastName' | 'company' | 'email', props: { placeholder?: string; type?: string; autoComplete?: string }) {
    return (
      <input
        id={`${id}-${key}`}
        value={draft[key]}
        onChange={(event) => set(key, event.target.value)}
        onBlur={() => touch(key)}
        className={`${inputClass} ${border(key)}`}
        {...props}
      />
    );
  }

  function phone(key: 'mobilePhone' | 'officePhone') {
    return (
      <input
        id={`${id}-${key}`}
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        value={draft[key]}
        onChange={(event) => set(key, event.target.value)}
        onBlur={() => { touch(key); set(key, formatPhone(draft[key])); }}
        placeholder="(212) 555-0142"
        className={`${inputClass} ${border(key)}`}
      />
    );
  }

  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => event.preventDefault()} noValidate aria-label="Contact profile">
      <div className="flex min-h-0 flex-1 flex-col gap-7 overflow-y-auto px-6 py-5">
        <fieldset className="m-0 space-y-3 border-0 p-0">
          <legend data-own-color className="mb-3 p-0 text-[0.72rem] font-bold uppercase tracking-[0.16em] text-[var(--heading-ink)]">Name</legend>
          <div className="grid grid-cols-2 gap-3">
            <Field label="First name" htmlFor={`${id}-firstName`} error={shown('firstName')}>{text('firstName', { autoComplete: 'given-name' })}</Field>
            <Field label="Last name" htmlFor={`${id}-lastName`}>{text('lastName', { autoComplete: 'family-name' })}</Field>
          </div>
          <Field label="Company" hint="If applicable" htmlFor={`${id}-company`}>{text('company', { autoComplete: 'organization', placeholder: 'e.g. Audio Advice' })}</Field>
        </fieldset>

        <fieldset className="m-0 space-y-3 border-0 p-0">
          <legend data-own-color className="mb-3 p-0 text-[0.72rem] font-bold uppercase tracking-[0.16em] text-[var(--heading-ink)]">Reach them</legend>
          <Field label="Email" htmlFor={`${id}-email`} error={shown('email')}>{text('email', { type: 'email', autoComplete: 'email', placeholder: 'name@example.com' })}</Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Mobile phone" htmlFor={`${id}-mobilePhone`} error={shown('mobilePhone')}>{phone('mobilePhone')}</Field>
            <Field label="Office phone" htmlFor={`${id}-officePhone`} error={shown('officePhone')}>{phone('officePhone')}</Field>
          </div>
        </fieldset>

        <fieldset className="m-0 border-0 p-0">
          <legend data-own-color className="mb-1 p-0 text-[0.72rem] font-bold uppercase tracking-[0.16em] text-[var(--heading-ink)]">Type</legend>
          <p className="m-0 mb-3 text-xs text-[var(--muted)]">Pick all that apply. Seller and buyer also show up on their own from sales history.</p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Contact type">
            {PROFILE_TYPES.map((type) => {
              const on = draft.types.includes(type);
              return (
                <button
                  key={type}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleType(type)}
                  className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold transition ${on ? 'border-[var(--accent)] bg-[var(--accent-soft-bg)] text-[var(--accent)]' : 'border-[var(--line)] text-[var(--muted)] hover:text-[var(--ink)]'}`}
                >
                  <span className={`inline-flex h-4 w-4 items-center justify-center rounded border ${on ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]' : 'border-[var(--line)]'}`} aria-hidden="true">
                    {on ? <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg> : null}
                  </span>
                  {PROFILE_TYPE_LABELS[type]}
                </button>
              );
            })}
          </div>
          {shown('types') ? <p className="m-0 mt-2 text-xs text-[var(--chip-danger-ink)]">{errors.types}</p> : null}
        </fieldset>

        {anyTouched && errors.form ? <p className="m-0 rounded-lg border border-[var(--chip-danger-border)] bg-[var(--chip-danger-bg)] px-3 py-2 text-xs text-[var(--chip-danger-ink)]">{errors.form}</p> : null}
      </div>

      <div className="border-t border-[var(--line)] px-6 py-4">
        <p id={`${id}-save-note`} className="m-0 mb-3 flex items-center gap-2 text-xs text-[var(--muted)]">
          <span className={`inline-block h-2 w-2 rounded-full ${problems === 0 ? 'bg-[var(--chip-success-ink)]' : 'bg-[var(--chip-warning-ink)]'}`} aria-hidden="true" />
          {problems === 0 ? 'Profile looks complete.' : `${problems} thing${problems === 1 ? '' : 's'} to finish.`} {SAVE_OFF_NOTE}
        </p>
        <div className="flex gap-2">
          <button type="button" onClick={onCancel} className="inline-flex flex-1 items-center justify-center rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm font-semibold text-[var(--ink)] hover:border-[var(--accent)]">Cancel</button>
          <button type="submit" disabled aria-describedby={`${id}-save-note`} className="inline-flex flex-1 cursor-not-allowed items-center justify-center rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-ink)] opacity-45">Save profile</button>
        </div>
      </div>
    </form>
  );
}

/** The profile form in the right-hand panel: empty for "New contact", filled in for "Edit profile" on a profile page. */
export function ProfileDrawer({ onClose, title = 'New contact', subtitle = 'A seller, buyer or vendor.', initial }: {
  onClose: () => void;
  title?: string;
  subtitle?: string;
  initial?: ContactProfileDraft;
}) {
  return (
    <CrmDrawer title={title} subtitle={subtitle} onClose={onClose}>
      <ContactProfileForm initial={initial} onCancel={onClose} />
    </CrmDrawer>
  );
}

import { useId, useMemo, useState } from 'react';
import type { CrmWant, CrmWantInput } from '@/services/app-api/crm';
import { CrmDrawer } from './CrmDrawer';
import { displayName } from './contactDirectory';
import { ContactPicker, Field, fieldClass, SaveFooter, Section } from './formParts';
import { formatCents, parseDollars } from './pipeline';
import { useSave } from './useSave';
import { draftFromWant, emptyWant, stockFits, validateWant, wantInput, wantLabel, type StockItem, type WantDraft, type WantErrors } from './wantList';

/** Add a want, or change one with `editing`. */
export function WantFormDrawer({ stock, editing, off, onSave, onClose }: {
  stock: StockItem[] | null; editing?: CrmWant; /** Why it can't be saved right now. */ off?: string; onSave: (input: CrmWantInput) => Promise<void>; onClose: () => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState<WantDraft>(() => (editing ? draftFromWant(editing) : emptyWant()));
  const [touched, setTouched] = useState<Partial<Record<keyof WantErrors, boolean>>>({});
  const errors = useMemo(() => validateWant(draft), [draft]);
  const { saving, error, run } = useSave();
  const close = () => { if (!saving) onClose(); };
  const submit = () => {
    setTouched({ contact: true, phone: true, email: true, brand: true, maxPrice: true });
    if (!off && !Object.keys(errors).length) void run(() => onSave(wantInput(draft)));
  };
  const set = <K extends keyof WantDraft>(key: K, value: WantDraft[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const shown = (key: keyof WantErrors) => (touched[key] ? errors[key] : undefined);
  const border = (key: keyof WantErrors) => (shown(key) ? 'border-[var(--chip-danger-border)]' : 'border-[var(--line)]');
  const preview = useMemo(() => {
    if (!stock || draft.brand.trim().length < 2) return null;
    const want = { brand: draft.brand, model: draft.model || null, category: draft.category || null };
    return stock.filter((item) => stockFits(want, item));
  }, [stock, draft.brand, draft.model, draft.category]);
  const budget = parseDollars(draft.maxPrice);

  return (
    <CrmDrawer title={editing ? 'Edit want' : 'Add a want'} subtitle={editing ? wantLabel(editing) : 'Someone waiting for a specific piece.'} onClose={close}>
      <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => { event.preventDefault(); submit(); }} noValidate aria-label="Want">
        <div className="flex min-h-0 flex-1 flex-col gap-7 overflow-y-auto px-5 py-5 sm:px-6">
          <Section title="Who">
            <Field id={`${id}-contact`} label="Customer" error={shown('contact')}>
              <ContactPicker
                id={`${id}-contact`}
                draft={draft}
                invalid={Boolean(shown('contact'))}
                looseNote="Pick one from the list, or add a phone number or email below."
                onPick={(contact) => setDraft((current) => ({ ...current, contactId: contact.id, contactLabel: displayName(contact) }))}
                onType={(text) => setDraft((current) => ({ ...current, contactId: null, contactLabel: text }))}
                onBlur={() => setTouched((current) => ({ ...current, contact: true }))}
              />
            </Field>
            {draft.contactId ? null : (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field id={`${id}-phone`} label="Phone" error={shown('phone')}>
                  <input id={`${id}-phone`} type="tel" value={draft.phone} maxLength={40} onChange={(event) => set('phone', event.target.value)} onBlur={() => setTouched((current) => ({ ...current, phone: true }))} autoComplete="off" className={`${fieldClass} ${border('phone')}`} />
                </Field>
                <Field id={`${id}-email`} label="Email" error={shown('email')}>
                  <input id={`${id}-email`} type="email" value={draft.email} onChange={(event) => set('email', event.target.value)} onBlur={() => setTouched((current) => ({ ...current, email: true }))} autoComplete="off" className={`${fieldClass} ${border('email')}`} />
                </Field>
              </div>
            )}
          </Section>
          <Section title="What they want">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id={`${id}-brand`} label="Brand" error={shown('brand')}>
                <input id={`${id}-brand`} value={draft.brand} onChange={(event) => set('brand', event.target.value)} onBlur={() => setTouched((current) => ({ ...current, brand: true }))} placeholder="e.g. McIntosh" className={`${fieldClass} ${border('brand')}`} />
              </Field>
              <Field id={`${id}-model`} label="Model" hint="Optional">
                <input id={`${id}-model`} value={draft.model} onChange={(event) => set('model', event.target.value)} placeholder="e.g. MC275" className={`${fieldClass} border-[var(--line)]`} />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id={`${id}-category`} label="Kind" hint="If no model">
                <input id={`${id}-category`} value={draft.category} onChange={(event) => set('category', event.target.value)} placeholder="e.g. amplifier" className={`${fieldClass} border-[var(--line)]`} />
              </Field>
              <Field id={`${id}-budget`} label="Up to" hint="Optional" error={shown('maxPrice')}>
                <input id={`${id}-budget`} value={draft.maxPrice} onChange={(event) => set('maxPrice', event.target.value)} onBlur={() => setTouched((current) => ({ ...current, maxPrice: true }))} inputMode="decimal" placeholder="$0" className={`${fieldClass} ${border('maxPrice')}`} />
              </Field>
            </div>
            {preview ? (
              <div className="rounded-xl border border-[var(--line)] bg-[var(--bg)] p-3 text-sm" aria-live="polite">
                <p className="m-0 font-semibold text-[var(--ink)]">{preview.length ? `${preview.length} in stock now` : 'Nothing in stock fits yet'}</p>
                <ul className="m-0 mt-1 flex list-none flex-col gap-0.5 p-0 text-xs text-[var(--muted)]">
                  {preview.slice(0, 5).map((item) => (
                    <li key={item.id}>{item.title} · {formatCents(item.priceCents)}{typeof budget === 'number' && item.priceCents !== null && item.priceCents > budget ? ' (over budget)' : ''}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </Section>
          <Section title="Notes">
            <textarea aria-label="Notes" rows={3} maxLength={2000} value={draft.notes} onChange={(event) => set('notes', event.target.value)} placeholder="Finish, condition, how soon…" className={`${fieldClass} resize-y border-[var(--line)] leading-relaxed`} />
          </Section>
        </div>
        <SaveFooter id={id} problems={Object.keys(errors).length} note={off} off={Boolean(off)} saving={saving} error={error} saveLabel="Save want" onCancel={close} />
      </form>
    </CrmDrawer>
  );
}

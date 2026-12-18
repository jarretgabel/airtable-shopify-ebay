import { useId, useMemo, useState, type ReactNode } from 'react';
import { CrmDrawer } from './CrmDrawer';
import { formatPhone } from './contactProfile';
import { EMPTY_VENDOR, suggestBrands, validateVendor, VENDOR_KIND_HINTS, VENDOR_KIND_LABELS, VENDOR_KINDS, type VendorDraft, type VendorErrors } from './vendors';

const SAVE_OFF_NOTE = 'Saving is off in this preview. The database needs a vendors table first.';
const fieldClass = 'w-full rounded-lg border bg-[var(--bg)] px-3 py-2 text-sm text-[var(--ink)] outline-none transition placeholder:text-[var(--muted)] focus:border-[var(--accent)]';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="m-0 min-w-0 border-0 p-0">
      <legend data-own-color className="mb-3 p-0 text-[0.72rem] font-bold uppercase tracking-[0.16em] text-[var(--heading-ink)]">{title}</legend>
      <div className="space-y-3">{children}</div>
    </fieldset>
  );
}

function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 flex items-baseline justify-between gap-2 text-xs font-semibold text-[var(--ink)]">
        <span>{label}</span>
        {hint ? <span className="font-normal text-[var(--muted)]">{hint}</span> : null}
      </label>
      {children}
      {error ? <p className="m-0 mt-1 text-xs text-[var(--chip-danger-ink)]">{error}</p> : null}
    </div>
  );
}

/** Brands this vendor carries: type to search the store's brand list, click to add. Names not on the list can be added too. */
function BrandPicker({ id, brands, allBrands, onChange }: { id: string; brands: string[]; allBrands: string[]; onChange: (next: string[]) => void }) {
  const [text, setText] = useState('');
  const suggestions = useMemo(() => suggestBrands(allBrands, text, brands), [allBrands, text, brands]);
  const typed = text.trim();
  const canAddTyped = typed.length > 1 && !brands.some((brand) => brand.toLowerCase() === typed.toLowerCase())
    && !suggestions.some((brand) => brand.toLowerCase() === typed.toLowerCase());
  const add = (brand: string) => { onChange([...brands, brand]); setText(''); };

  return (
    <div>
      {brands.length > 0 ? (
        <ul className="m-0 mb-2 flex list-none flex-wrap gap-1.5 p-0" aria-label="Brands added">
          {brands.map((brand) => (
            <li key={brand} className="inline-flex items-center gap-1 rounded-full border border-[var(--line)] bg-[var(--panel-soft)] py-0.5 pl-2.5 pr-1 text-xs text-[var(--ink)]">
              {brand}
              <button type="button" aria-label={`Remove ${brand}`} onClick={() => onChange(brands.filter((item) => item !== brand))} className="rounded-full px-1 text-[var(--muted)] hover:text-[var(--ink)]">×</button>
            </li>
          ))}
        </ul>
      ) : null}
      <input
        id={id}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return;
          event.preventDefault();
          if (suggestions[0]) add(suggestions[0]);
          else if (canAddTyped) add(typed);
        }}
        placeholder={allBrands.length ? `Search ${allBrands.length.toLocaleString('en-US')} brands` : 'Type a brand'}
        autoComplete="off"
        className={`${fieldClass} border-[var(--line)]`}
      />
      {suggestions.length > 0 || canAddTyped ? (
        <ul className="m-0 mt-1 list-none overflow-hidden rounded-lg border border-[var(--line)] bg-[var(--panel)] p-0" role="listbox" aria-label="Matching brands">
          {suggestions.map((brand) => (
            <li key={brand}>
              <button type="button" role="option" aria-selected="false" onClick={() => add(brand)} className="block w-full px-3 py-1.5 text-left text-sm text-[var(--ink)] hover:bg-[var(--accent-soft-bg)]">{brand}</button>
            </li>
          ))}
          {canAddTyped ? (
            <li>
              <button type="button" role="option" aria-selected="false" onClick={() => add(typed)} className="block w-full px-3 py-1.5 text-left text-sm text-[var(--accent)] hover:bg-[var(--accent-soft-bg)]">Add “{typed}” (not on the store's brand list)</button>
            </li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}

/** New vendor or Edit vendor. Save is off until the vendors table exists. */
export function VendorForm({ initial = EMPTY_VENDOR, allBrands, onCancel }: { initial?: VendorDraft; allBrands: string[]; onCancel: () => void }) {
  const id = useId();
  const [draft, setDraft] = useState<VendorDraft>(initial);
  const [touched, setTouched] = useState<Partial<Record<keyof VendorErrors, boolean>>>({});
  const errors = useMemo(() => validateVendor(draft), [draft]);
  const problems = Object.keys(errors).length;
  const set = <K extends keyof VendorDraft>(key: K, value: VendorDraft[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const touch = (key: keyof VendorErrors) => setTouched((current) => ({ ...current, [key]: true }));
  const shown = (key: keyof VendorErrors) => (touched[key] ? errors[key] : undefined);
  const border = (key: keyof VendorErrors) => (shown(key) ? 'border-[var(--chip-danger-border)]' : 'border-[var(--line)]');

  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => event.preventDefault()} noValidate aria-label="Vendor">
      <div className="flex min-h-0 flex-1 flex-col gap-7 overflow-y-auto px-5 py-5 sm:px-6">
        <Section title="Company">
          <Field id={`${id}-name`} label="Company name" error={shown('name')}>
            <input id={`${id}-name`} value={draft.name} onChange={(event) => set('name', event.target.value)} onBlur={() => touch('name')} placeholder="e.g. Sound Distribution Co." className={`${fieldClass} ${border('name')}`} />
          </Field>
          <div>
            <p className="m-0 mb-1.5 text-xs font-semibold text-[var(--ink)]">Kind</p>
            <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Vendor kind">
              {VENDOR_KINDS.map((kind) => {
                const on = draft.kind === kind;
                return (
                  <button
                    key={kind}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    aria-label={`${VENDOR_KIND_LABELS[kind]}: ${VENDOR_KIND_HINTS[kind]}`}
                    onClick={() => { set('kind', kind); touch('kind'); }}
                    className={`rounded-lg border px-3 py-2 text-left transition ${on ? 'border-[var(--accent)] bg-[var(--accent-soft-bg)]' : 'border-[var(--line)] hover:border-[var(--accent)]'}`}
                  >
                    <span className={`block text-sm font-semibold ${on ? 'text-[var(--accent)]' : 'text-[var(--ink)]'}`}>{VENDOR_KIND_LABELS[kind]}</span>
                    <span className="block text-[0.72rem] leading-snug text-[var(--muted)]">{VENDOR_KIND_HINTS[kind]}</span>
                  </button>
                );
              })}
            </div>
            {shown('kind') ? <p className="m-0 mt-1 text-xs text-[var(--chip-danger-ink)]">{errors.kind}</p> : null}
          </div>
          <Field id={`${id}-web`} label="Website" hint="Optional" error={shown('website')}>
            <input id={`${id}-web`} value={draft.website} onChange={(event) => set('website', event.target.value)} onBlur={() => touch('website')} placeholder="example.com" inputMode="url" className={`${fieldClass} ${border('website')}`} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id={`${id}-acct`} label="Our account number" hint="Optional">
              <input id={`${id}-acct`} value={draft.accountNumber} onChange={(event) => set('accountNumber', event.target.value)} className={`${fieldClass} border-[var(--line)]`} />
            </Field>
            <Field id={`${id}-terms`} label="Terms" hint="Optional">
              <input id={`${id}-terms`} value={draft.terms} onChange={(event) => set('terms', event.target.value)} placeholder="e.g. Net 30" className={`${fieldClass} border-[var(--line)]`} />
            </Field>
          </div>
        </Section>

        <Section title="Main contact">
          <Field id={`${id}-cname`} label="Name" hint="Optional">
            <input id={`${id}-cname`} value={draft.contactName} onChange={(event) => set('contactName', event.target.value)} placeholder="Our rep" className={`${fieldClass} border-[var(--line)]`} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id={`${id}-cemail`} label="Email" error={shown('contactEmail')}>
              <input id={`${id}-cemail`} type="email" value={draft.contactEmail} onChange={(event) => set('contactEmail', event.target.value)} onBlur={() => touch('contactEmail')} className={`${fieldClass} ${border('contactEmail')}`} />
            </Field>
            <Field id={`${id}-cphone`} label="Phone" error={shown('contactPhone')}>
              <input id={`${id}-cphone`} type="tel" value={draft.contactPhone} onChange={(event) => set('contactPhone', event.target.value)} onBlur={() => { touch('contactPhone'); set('contactPhone', formatPhone(draft.contactPhone)); }} className={`${fieldClass} ${border('contactPhone')}`} />
            </Field>
          </div>
        </Section>

        <Section title="Brands they carry">
          <BrandPicker id={`${id}-brands`} brands={draft.brands} allBrands={allBrands} onChange={(next) => set('brands', next)} />
        </Section>

        <Section title="Notes">
          <textarea id={`${id}-notes`} aria-label="Notes" rows={3} value={draft.notes} onChange={(event) => set('notes', event.target.value)} placeholder="Minimums, shipping, who to call for returns…" className={`${fieldClass} resize-y border-[var(--line)] leading-relaxed`} />
        </Section>
      </div>

      <div className="border-t border-[var(--line)] px-5 py-4 sm:px-6">
        <p id={`${id}-save-note`} className="m-0 mb-3 flex items-center gap-2 text-xs text-[var(--muted)]">
          <span className={`inline-block h-2 w-2 shrink-0 rounded-full ${problems === 0 ? 'bg-[var(--chip-success-ink)]' : 'bg-[var(--chip-warning-ink)]'}`} aria-hidden="true" />
          <span>{problems === 0 ? 'Ready to save.' : `${problems} thing${problems === 1 ? '' : 's'} to finish.`} {SAVE_OFF_NOTE}</span>
        </p>
        <div className="flex gap-2">
          <button type="button" onClick={onCancel} className="inline-flex flex-1 items-center justify-center rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm font-semibold text-[var(--ink)] hover:border-[var(--accent)]">Cancel</button>
          <button type="submit" disabled aria-describedby={`${id}-save-note`} className="inline-flex flex-1 cursor-not-allowed items-center justify-center rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-ink)] opacity-45">Save vendor</button>
        </div>
      </div>
    </form>
  );
}

export function VendorFormDrawer({ title, subtitle, initial, allBrands, onClose }: { title: string; subtitle?: string; initial?: VendorDraft; allBrands: string[]; onClose: () => void }) {
  return (
    <CrmDrawer title={title} subtitle={subtitle} onClose={onClose}>
      <VendorForm initial={initial} allBrands={allBrands} onCancel={onClose} />
    </CrmDrawer>
  );
}

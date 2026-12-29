import { useId, useMemo, useState } from 'react';
import type { CrmPickup, CrmPickupInput } from '@/services/app-api/crm';
import { displayName } from './contactDirectory';
import { ContactPicker, Field, fieldClass, SaveFooter, Section } from './formParts';
import { draftFromPickup, emptyPickup, pickupInput, todayIso, validatePickup, type PickupDraft } from './pickups';
import { useSave } from './useSave';

/** New pickup, or correct one with `editing`. */
export function PickupForm({ now, editing, onSave, onCancel }: { now: Date; editing?: CrmPickup; onSave: (input: CrmPickupInput) => Promise<void>; onCancel: () => void }) {
  const id = useId();
  const [draft, setDraft] = useState<PickupDraft>(() => (editing ? draftFromPickup(editing) : emptyPickup()));
  const [touched, setTouched] = useState<Partial<Record<'contact' | 'address' | 'items' | 'day', boolean>>>({});
  const errors = useMemo(() => validatePickup(draft, now, editing?.day), [draft, now, editing]);
  const { saving, error, run } = useSave();
  const set = <K extends keyof PickupDraft>(key: K, value: PickupDraft[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const touch = (key: 'contact' | 'address' | 'items' | 'day') => setTouched((current) => ({ ...current, [key]: true }));
  const shown = (key: 'contact' | 'address' | 'items' | 'day') => (touched[key] ? errors[key] : undefined);
  const border = (key: 'contact' | 'address' | 'items' | 'day') => (shown(key) ? 'border-[var(--chip-danger-border)]' : 'border-[var(--line)]');

  const submit = () => {
    setTouched({ contact: true, address: true, items: true, day: true });
    if (!Object.keys(errors).length) void run(() => onSave(pickupInput(draft)));
  };

  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => { event.preventDefault(); submit(); }} noValidate aria-label="Pickup">
      <div className="flex min-h-0 flex-1 flex-col gap-7 overflow-y-auto px-5 py-5 sm:px-6">
        <Section title="Who and where">
          <Field id={`${id}-contact`} label="Seller" error={shown('contact')}>
            <ContactPicker
              id={`${id}-contact`}
              draft={draft}
              invalid={Boolean(shown('contact'))}
              looseNote="It will save with just this name."
              onPick={(contact) => setDraft((current) => ({ ...current, contactId: contact.id, contactLabel: displayName(contact) }))}
              onType={(text) => setDraft((current) => ({ ...current, contactId: null, contactLabel: text }))}
              onBlur={() => touch('contact')}
            />
          </Field>
          <Field id={`${id}-phone`} label="Phone" hint="Optional">
            <input id={`${id}-phone`} type="tel" value={draft.phone} maxLength={40} onChange={(event) => set('phone', event.target.value)} placeholder={editing?.contactPhone ?? 'For the crew to call'} className={`${fieldClass} border-[var(--line)]`} />
          </Field>
          <Field id={`${id}-address`} label="Address" error={shown('address')}>
            <textarea id={`${id}-address`} rows={2} value={draft.address} onChange={(event) => set('address', event.target.value)} onBlur={() => touch('address')} placeholder="Street, apartment, city" className={`${fieldClass} resize-y ${border('address')}`} />
          </Field>
          <Field id={`${id}-items`} label="Picking up" error={shown('items')}>
            <input id={`${id}-items`} value={draft.items} onChange={(event) => set('items', event.target.value)} onBlur={() => touch('items')} placeholder="e.g. 2 speakers, 1 amp" className={`${fieldClass} ${border('items')}`} />
          </Field>
        </Section>
        <Section title="When">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id={`${id}-day`} label="Day" hint="Blank if not agreed" error={shown('day')}>
              <input id={`${id}-day`} type="date" value={draft.day} min={editing?.day && editing.day < todayIso(now) ? editing.day : todayIso(now)} onChange={(event) => set('day', event.target.value)} onBlur={() => touch('day')} className={`${fieldClass} ${border('day')}`} />
            </Field>
            <Field id={`${id}-window`} label="Time" hint="Optional">
              <input id={`${id}-window`} value={draft.window} onChange={(event) => set('window', event.target.value)} placeholder="e.g. 10am-12pm" className={`${fieldClass} border-[var(--line)]`} />
            </Field>
          </div>
          <Field id={`${id}-crew`} label="Crew" hint="Optional">
            <input id={`${id}-crew`} value={draft.crew} onChange={(event) => set('crew', event.target.value)} placeholder="Who's going" className={`${fieldClass} border-[var(--line)]`} />
          </Field>
        </Section>
        <Section title="Notes">
          <textarea aria-label="Notes" rows={3} maxLength={2000} value={draft.notes} onChange={(event) => set('notes', event.target.value)} placeholder="Stairs, parking, doorman, heavy pieces…" className={`${fieldClass} resize-y border-[var(--line)] leading-relaxed`} />
        </Section>
      </div>
      <SaveFooter id={id} problems={Object.keys(errors).length} saving={saving} error={error} saveLabel="Save pickup" onCancel={onCancel} />
    </form>
  );
}

import { useId, useMemo, useState } from 'react';
import type { CrmTradeInInput } from '@/services/app-api/crm';
import { displayName } from './contactDirectory';
import { ContactPicker, Field, fieldClass, SaveFooter, Section } from './formParts';
import { TRADE_IN_STAGE_LABELS, TRADE_IN_STAGES, tradeInInput, validateTradeIn, type TradeInDraft } from './tradeIns';
import { useSave } from './useSave';

/** New trade-in, or edit one by starting from its draft. */
export function TradeInForm({ initial, onSave, onCancel }: { initial: TradeInDraft; onSave: (input: CrmTradeInInput) => Promise<void>; onCancel: () => void }) {
  const id = useId();
  const [draft, setDraft] = useState<TradeInDraft>(initial);
  const [touched, setTouched] = useState<Partial<Record<'contact' | 'tradingIn' | 'offer', boolean>>>({});
  const errors = useMemo(() => validateTradeIn(draft), [draft]);
  const { saving, error, run } = useSave();
  const set = <K extends keyof TradeInDraft>(key: K, value: TradeInDraft[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const touch = (key: 'contact' | 'tradingIn' | 'offer') => setTouched((current) => ({ ...current, [key]: true }));
  const shown = (key: 'contact' | 'tradingIn' | 'offer') => (touched[key] ? errors[key] : undefined);
  const border = (key: 'contact' | 'tradingIn' | 'offer') => (shown(key) ? 'border-[var(--chip-danger-border)]' : 'border-[var(--line)]');

  const submit = () => {
    setTouched({ contact: true, tradingIn: true, offer: true });
    if (!Object.keys(errors).length) void run(() => onSave(tradeInInput(draft)));
  };

  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => { event.preventDefault(); submit(); }} noValidate aria-label="Trade-in">
      <div className="flex min-h-0 flex-1 flex-col gap-7 overflow-y-auto px-5 py-5 sm:px-6">
        <Section title="Trade-in">
          <Field id={`${id}-contact`} label="Customer" error={shown('contact')}>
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
          <Field id={`${id}-in`} label="Trading in" error={shown('tradingIn')}>
            <input id={`${id}-in`} value={draft.tradingIn} onChange={(event) => set('tradingIn', event.target.value)} onBlur={() => touch('tradingIn')} placeholder="e.g. Krell KSA-250" className={`${fieldClass} ${border('tradingIn')}`} />
          </Field>
          <Field id={`${id}-toward`} label="Toward" hint="Optional">
            <input id={`${id}-toward`} value={draft.toward} onChange={(event) => set('toward', event.target.value)} placeholder="What they're buying" className={`${fieldClass} border-[var(--line)]`} />
          </Field>
        </Section>
        <Section title="Where it stands">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id={`${id}-stage`} label="Stage">
              <select id={`${id}-stage`} value={draft.stage} onChange={(event) => set('stage', event.target.value as TradeInDraft['stage'])} className={`${fieldClass} border-[var(--line)]`}>
                {TRADE_IN_STAGES.map((stage) => <option key={stage} value={stage}>{TRADE_IN_STAGE_LABELS[stage]}</option>)}
              </select>
            </Field>
            <Field id={`${id}-offer`} label="Offer" hint="Adam's number" error={shown('offer')}>
              <input id={`${id}-offer`} value={draft.offer} onChange={(event) => set('offer', event.target.value)} onBlur={() => touch('offer')} inputMode="decimal" placeholder="$0" className={`${fieldClass} ${border('offer')}`} />
            </Field>
          </div>
          <Field id={`${id}-owner`} label="Owner" hint="Optional">
            <input id={`${id}-owner`} value={draft.owner} onChange={(event) => set('owner', event.target.value)} placeholder="Who's on it" className={`${fieldClass} border-[var(--line)]`} />
          </Field>
        </Section>
        <Section title="Notes">
          <textarea aria-label="Notes" rows={3} maxLength={2000} value={draft.notes} onChange={(event) => set('notes', event.target.value)} placeholder="Condition, box and manuals, what was agreed…" className={`${fieldClass} resize-y border-[var(--line)] leading-relaxed`} />
        </Section>
      </div>
      <SaveFooter id={id} problems={Object.keys(errors).length} saving={saving} error={error} saveLabel="Save trade-in" onCancel={onCancel} />
    </form>
  );
}

import { AppSectionTitle } from '@/components/app/AppSectionTitle';
import {
  successInlineBannerClass,
  tabFormControlClass,
  tabFormLabelClass,
  tabSectionSurfaceClass,
  warningInlineBannerClass,
} from '@/components/tabs/uiClasses';
import type { PickupSetPricingState } from '@/hooks/usePickupSetPricing';
import type { UsedGearPendingReviewAllocationMode } from '@/services/usedGearQueue';

interface PickupSetPricingSectionProps {
  state: PickupSetPricingState;
  recordId: string;
}

const secondaryButtonClass = 'rounded-xl border border-[var(--line)] bg-[var(--bg)] px-4 py-2.5 text-sm font-semibold text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-60';
const primaryButtonClass = 'rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-ink)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60';

/** Offer, paid, grand total and allocation for an item and the rest of its pickup set (#30); replaces the group pages. */
export function PickupSetPricingSection({ state, recordId }: PickupSetPricingSectionProps) {
  const { pricing } = state;
  if (!pricing) {
    return state.error ? <div className={warningInlineBannerClass}>{state.error}</div> : null;
  }

  const inSet = pricing.pickUpId !== null;
  return (
    <section className={tabSectionSurfaceClass} aria-label="Pricing">
      <AppSectionTitle title={inSet ? `Pricing for pickup set ${pricing.pickUpId}` : 'Pricing'} titleClassName="text-lg" className="pt-0" />
      <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
        {inSet
          ? `Saved separately with Save Prices, for all ${pricing.items.length} items in this set.`
          : 'Saved separately with Save Prices.'}
        {' '}With Equal Split and a grand total, the total is divided evenly into each item's offer.
      </p>

      {state.error ? <div className={`mt-3 ${warningInlineBannerClass}`}>{state.error}</div> : null}
      {state.message ? <div className={`mt-3 ${successInlineBannerClass}`}>{state.message}</div> : null}

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <label className="block">
          <span className={tabFormLabelClass}>Confirmed Grand Total</span>
          <input
            className={tabFormControlClass}
            inputMode="decimal"
            value={pricing.confirmedGrandTotal}
            disabled={state.saving}
            onChange={(event) => state.update({ confirmedGrandTotal: event.currentTarget.value })}
            placeholder="Optional total for the whole deal"
          />
        </label>
        <label className="block">
          <span className={tabFormLabelClass}>Allocation Mode</span>
          <select
            className={tabFormControlClass}
            value={pricing.allocationMode}
            disabled={state.saving}
            onChange={(event) => state.setAllocationMode(event.currentTarget.value as UsedGearPendingReviewAllocationMode)}
          >
            <option value="Equal Split">Equal Split</option>
            <option value="Manual Override">Manual Override</option>
          </select>
        </label>
        <label className="block md:col-span-2">
          <span className={tabFormLabelClass}>Allocation Notes</span>
          <textarea
            className={tabFormControlClass}
            rows={2}
            value={pricing.allocationNotes}
            disabled={state.saving}
            onChange={(event) => state.update({ allocationNotes: event.currentTarget.value })}
            placeholder="How the total was split, when it isn't even"
          />
        </label>
      </div>

      <ul className="mt-5 grid gap-3" aria-label="Item prices">
        {pricing.items.map((item) => (
          <li key={item.recordId} className="rounded-xl border border-[var(--line)] bg-[var(--bg)] p-3">
            <p className="m-0 text-sm font-semibold text-[var(--ink)]">
              {item.title}
              {item.recordId === recordId ? <span className="ml-2 text-xs font-medium text-[var(--muted)]">(this item)</span> : null}
            </p>
            {item.sku ? <p className="m-0 mt-0.5 text-xs text-[var(--muted)]">SKU {item.sku}</p> : null}
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--muted)]">Offer</span>
                <input
                  aria-label={`Offer for ${item.title}`}
                  className={tabFormControlClass}
                  inputMode="decimal"
                  value={item.offerAmount}
                  disabled={state.saving || state.equalSplit}
                  onChange={(event) => state.setItemAmount(item.recordId, 'offerAmount', event.currentTarget.value)}
                  placeholder={state.equalSplit ? 'Set by Equal Split' : ''}
                />
              </label>
              <label className="block">
                <span className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--muted)]">Paid</span>
                <input
                  aria-label={`Paid for ${item.title}`}
                  className={tabFormControlClass}
                  inputMode="decimal"
                  value={item.paidAmount}
                  disabled={state.saving}
                  onChange={(event) => state.setItemAmount(item.recordId, 'paidAmount', event.currentTarget.value)}
                />
              </label>
            </div>
          </li>
        ))}
      </ul>

      <div className="mt-4 flex flex-wrap justify-end gap-3">
        <button type="button" className={secondaryButtonClass} disabled={state.saving || !state.dirty} onClick={state.reset}>
          Reset Prices
        </button>
        <button type="button" className={primaryButtonClass} disabled={state.saving || !state.dirty} onClick={() => void state.save()}>
          {state.saving ? 'Saving...' : 'Save Prices'}
        </button>
      </div>
    </section>
  );
}

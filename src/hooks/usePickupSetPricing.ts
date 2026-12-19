import { useEffect, useState } from 'react';
import {
  loadPickupSetPricing,
  parsePickupSetAmount,
  savePickupSetPricing,
  type PickupSetPricing,
  type PickupSetPricingItem,
} from '@/services/usedGearPickupSetPricing';
import type { UsedGearPendingReviewAllocationMode } from '@/services/usedGearQueue';

interface UsePickupSetPricingOptions {
  recordId: string | null | undefined;
  enabled: boolean;
  /** After a save, whether this item now has an offer, paid amount or grand total (for the no-price warning). */
  onSaved: (hasNonCostPrice: boolean) => void;
}

type PricingField = 'offerAmount' | 'paidAmount';

/** Loads and saves the pickup-set prices shown on the intake form (#30). */
export function usePickupSetPricing({ recordId, enabled, onSaved }: UsePickupSetPricingOptions) {
  const [pricing, setPricing] = useState<PickupSetPricing | null>(null);
  const [saved, setSaved] = useState<PickupSetPricing | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled || !recordId) return undefined;
    let cancelled = false;
    setError(null);
    loadPickupSetPricing(recordId)
      .then((next) => {
        if (cancelled) return;
        setPricing(next);
        setSaved(next);
      })
      .catch((loadError: unknown) => {
        if (!cancelled) setError(loadError instanceof Error ? loadError.message : 'Unable to load the prices for this item.');
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, recordId]);

  const update = (patch: Partial<Pick<PickupSetPricing, 'confirmedGrandTotal' | 'allocationMode' | 'allocationNotes'>>) => {
    setMessage(null);
    setPricing((current) => current ? { ...current, ...patch } : current);
  };

  const setAllocationMode = (allocationMode: UsedGearPendingReviewAllocationMode) => update({ allocationMode });

  const setItemAmount = (itemId: string, field: PricingField, value: string) => {
    setMessage(null);
    setPricing((current) => current
      ? { ...current, items: current.items.map((item) => item.recordId === itemId ? { ...item, [field]: value } : item) }
      : current);
  };

  const dirty = Boolean(pricing && saved && JSON.stringify(pricing) !== JSON.stringify(saved));
  const equalSplit = Boolean(pricing && pricing.allocationMode === 'Equal Split' && parsePickupSetAmount(pricing.confirmedGrandTotal) !== null);

  const save = async () => {
    if (!pricing || !recordId) return;
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      await savePickupSetPricing(pricing);
      const next = await loadPickupSetPricing(recordId);
      setPricing(next);
      setSaved(next);
      const self = next.items.find((item: PickupSetPricingItem) => item.recordId === recordId);
      onSaved(Boolean(parsePickupSetAmount(next.confirmedGrandTotal) !== null || self?.offerAmount.trim() || self?.paidAmount.trim()));
      setMessage(next.pickUpId ? `Saved prices for all ${next.items.length} items in ${next.pickUpId}.` : 'Saved prices.');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Unable to save the prices.');
    } finally {
      setSaving(false);
    }
  };

  const reset = () => {
    setMessage(null);
    setPricing(saved);
  };

  return { pricing, saving, error, message, dirty, equalSplit, update, setAllocationMode, setItemAmount, save, reset };
}

export type PickupSetPricingState = ReturnType<typeof usePickupSetPricing>;

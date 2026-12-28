import { useEffect, useState } from 'react';
import { crmAppApi } from '@/services/app-api';
import type { CrmContactDetail, CrmDeal } from '@/services/app-api/crm';
import { loadUsedGearOperationalRecord } from '@/services/usedGearQueue';
import { toGear, type LeadGear } from './leads';
import { findContact, photosOf, type LeadPhoto } from './useLeads';

export interface DealsData { ready: boolean; deals: CrmDeal[] }

/** Every deal. `ready` is false until the database has a deals table. */
export function useDeals(enabled: boolean, attempt: number): { data: DealsData | null; failed: boolean } {
  const [data, setData] = useState<DealsData | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setData(null);
    setFailed(false);
    crmAppApi.listCrmDeals()
      .then((result) => { if (!cancelled) setData(result); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [enabled, attempt]);

  return { data, failed };
}

export interface DealContext {
  /** undefined while loading, null when the deal has no saved contact. */
  contact: CrmContactDetail | null | undefined;
  contactFailed: boolean;
  /** From the linked quote request; undefined while loading. */
  gear: LeadGear[] | undefined;
  photos: LeadPhoto[] | undefined;
  gearFailed: boolean;
}

const EMPTY: DealContext = { contact: undefined, contactFailed: false, gear: undefined, photos: undefined, gearFailed: false };

/** What sits around one deal: the person's history, and the gear and photos they sent. Each loads on its own. */
export function useDealContext(deal: CrmDeal | null, attempt: number): DealContext {
  const [context, setContext] = useState<DealContext>(EMPTY);

  useEffect(() => {
    if (!deal) return;
    let cancelled = false;
    const patch = (next: Partial<DealContext>) => { if (!cancelled) setContext((current) => ({ ...current, ...next })); };
    setContext((current) => (attempt > 0 ? { ...current, contact: undefined, contactFailed: false } : EMPTY));
    (deal.contactId ? crmAppApi.getCrmContact(deal.contactId) : findContact(deal.contactEmail))
      .then((contact) => patch({ contact }))
      .catch(() => patch({ contact: null, contactFailed: true }));
    Promise.all(deal.itemRecordIds.map((id) => loadUsedGearOperationalRecord(id)))
      .then((records) => patch({ gear: records.map(toGear), photos: records.flatMap(photosOf) }))
      .catch(() => patch({ gear: [], photos: [], gearFailed: true }));
    return () => { cancelled = true; };
  }, [deal, attempt]);

  return context;
}

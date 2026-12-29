import { useCallback, useEffect, useState } from 'react';
import { crmAppApi } from '@/services/app-api';
import type { CrmContactDetail, CrmDeal, CrmOption } from '@/services/app-api/crm';
import { loadUsedGearOperationalRecord } from '@/services/usedGearQueue';
import { stageDays } from './crmSettings';
import type { StageDays } from './deals';
import { toGear, type LeadGear } from './leads';
import { findContact, photosOf, type LeadPhoto } from './useLeads';

export interface DealsData { ready: boolean; deals: CrmDeal[]; days: StageDays }

/** Every deal, with the follow-up timing from CRM settings. The built-in timing is used if the settings can't load. */
export async function loadDeals(): Promise<DealsData> {
  const [result, options] = await Promise.all([
    crmAppApi.listCrmDeals(),
    crmAppApi.listCrmOptions().then(({ rows }) => rows).catch((): CrmOption[] => []),
  ]);
  return { ...result, days: stageDays(options) };
}

/** Every deal. `ready` is false until the backend has the route. `showSaved` swaps in a deal that was just saved. */
export function useDeals(enabled: boolean, attempt: number): { data: DealsData | null; failed: boolean; showSaved: (deal: CrmDeal) => void } {
  const [data, setData] = useState<DealsData | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setData(null);
    setFailed(false);
    loadDeals()
      .then((result) => { if (!cancelled) setData(result); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [enabled, attempt]);

  const showSaved = useCallback((deal: CrmDeal) => setData((current) => current && { ...current, deals: [deal, ...current.deals.filter((item) => item.id !== deal.id)] }), []);
  return { data, failed, showSaved };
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
  // By value, so moving a stage doesn't load the gear and contact again.
  const id = deal?.id ?? null;
  const contactId = deal?.contactId ?? null;
  const contactEmail = deal?.contactEmail ?? null;
  const recordIds = deal?.itemRecordIds.join('|') ?? '';

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    const patch = (next: Partial<DealContext>) => { if (!cancelled) setContext((current) => ({ ...current, ...next })); };
    setContext((current) => (attempt > 0 ? { ...current, contact: undefined, contactFailed: false } : EMPTY));
    (contactId ? crmAppApi.getCrmContact(contactId) : findContact(contactEmail))
      .then((contact) => patch({ contact }))
      .catch(() => patch({ contact: null, contactFailed: true }));
    Promise.all(recordIds.split('|').filter(Boolean).map((recordId) => loadUsedGearOperationalRecord(recordId)))
      .then((records) => patch({ gear: records.map(toGear), photos: records.flatMap(photosOf) }))
      .catch(() => patch({ gear: [], photos: [], gearFailed: true }));
    return () => { cancelled = true; };
  }, [id, contactId, contactEmail, recordIds, attempt]);

  return context;
}

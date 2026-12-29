import { useCallback, useEffect, useMemo, useState } from 'react';
import { crmAppApi } from '@/services/app-api';
import type { CrmContactDetail, CrmDueFollowUp, CrmEmailThread, CrmLeadState, CrmLeadTriage, CrmLeadValue } from '@/services/app-api/crm';
import { getRecordPhotoUrls } from '@/services/recordPhotos';
import { loadPendingReviewQueue, loadTrashQueue, loadUsedGearOperationalRecord } from '@/services/usedGearQueue';
import type { ListingRecord } from '@/types/records';
import { useCrmLeadCountsStore } from '@/stores/crmLeadCountsStore';
import { buildLeads, combineLeads, countLeads, LEAD_FIELDS, toGear, type CrmLead } from './leads';
import { withSavedRow, type LeadStates } from './leadStatus';
import { loadEmail } from './useEmail';
import { buildThreadLookup, type EmailState } from './waiting';

export interface LeadsData {
  leads: CrmLead[];
  due: CrmDueFollowUp[];
  /** Saved statuses, or null when they could not load. */
  states: LeadStates | null;
  threads: CrmEmailThread[];
  email: EmailState;
  /** The AI check by lead id, or null when it could not load. */
  triage: ReadonlyMap<string, CrmLeadTriage> | null;
  /** The AI value estimates by lead id, or null when they could not load. */
  values: ReadonlyMap<string, CrmLeadValue> | null;
}

/** What was loaded, kept apart so a save can swap one row. */
type Loaded = Omit<LeadsData, 'leads' | 'states'> & { requests: CrmLead[]; rows: CrmLeadState[] | null };

/** Open and unqualified leads, their saved statuses, and which sellers have a follow-up due. */
async function loadLeads(): Promise<Loaded> {
  const [pending, trash, due, states, email, triage, values] = await Promise.all([
    loadPendingReviewQueue(LEAD_FIELDS),
    loadTrashQueue(LEAD_FIELDS),
    crmAppApi.getCrmDueFollowUps().catch(() => [] as CrmDueFollowUp[]),
    crmAppApi.listCrmLeadStates().catch(() => ({ ready: false, rows: [] })),
    loadEmail().catch(() => null),
    crmAppApi.listCrmLeadTriage().catch(() => ({ ready: false, rows: [] })),
    crmAppApi.listCrmLeadValues().catch(() => ({ ready: false, rows: [] })),
  ]);
  return {
    requests: [...buildLeads(pending, true), ...buildLeads(trash, false)],
    due,
    rows: states.ready ? states.rows : null,
    threads: email?.ready ? email.threads : [],
    email: !email ? 'failed' : email.ready ? 'ready' : 'off',
    triage: triage.ready ? new Map(triage.rows.map((row) => [row.submissionKey, row])) : null,
    values: values.ready ? new Map(values.rows.map((row) => [row.submissionKey, row])) : null,
  };
}

export function useLeads(enabled: boolean, attempt: number): { data: LeadsData | null; failed: boolean; showSaved: (row: CrmLeadState) => void; showTriage: (row: CrmLeadTriage) => void; showValue: (row: CrmLeadValue) => void } {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setLoaded(null);
    setFailed(false);
    loadLeads()
      .then((result) => { if (!cancelled) setLoaded(result); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [enabled, attempt]);

  const data = useMemo((): LeadsData | null => {
    if (!loaded) return null;
    const { requests, rows, ...rest } = loaded;
    return { ...rest, leads: combineLeads(requests, rows ?? []), states: rows && new Map(rows.map((row) => [row.submissionKey ?? row.id ?? '', row])) };
  }, [loaded]);

  useEffect(() => {
    if (data) useCrmLeadCountsStore.getState().setCounts(countLeads(data.leads, data.due, new Date(), { states: data.states, threadsFor: buildThreadLookup(data.threads), triage: data.triage }));
  }, [data]);

  const showSaved = useCallback((row: CrmLeadState) => setLoaded((current) => current && { ...current, rows: withSavedRow(current.rows ?? [], row) }), []);
  const showTriage = useCallback((row: CrmLeadTriage) => setLoaded((current) => current && { ...current, triage: new Map(current.triage).set(row.submissionKey, row) }), []);
  const showValue = useCallback((row: CrmLeadValue) => setLoaded((current) => current && { ...current, values: new Map(current.values).set(row.submissionKey, row) }), []);
  return { data, failed, showSaved, showTriage, showValue };
}

export interface LeadPhoto { url: string; title: string }

export interface LeadContext {
  /** Their CRM contact, if we have one; undefined while loading, null when there is none. */
  contact: CrmContactDetail | null | undefined;
  contactFailed: boolean;
  photos: LeadPhoto[] | undefined;
  photosFailed: boolean;
}

const EMPTY_CONTEXT: LeadContext = { contact: undefined, contactFailed: false, photos: undefined, photosFailed: false };

export async function findContact(email: string | null): Promise<CrmContactDetail | null> {
  if (!email) return null;
  const wanted = email.trim().toLowerCase();
  const match = (await crmAppApi.listCrmContacts(wanted)).find((row) => row.email?.trim().toLowerCase() === wanted);
  return match ? crmAppApi.getCrmContact(match.id) : null;
}

export const photosOf = (record: ListingRecord): LeadPhoto[] => (
  getRecordPhotoUrls(record, 800).map((url) => ({ url, title: toGear(record).title }))
);

async function loadPhotos(recordIds: string[]): Promise<LeadPhoto[]> {
  return (await Promise.all(recordIds.map(async (id) => photosOf(await loadUsedGearOperationalRecord(id))))).flat();
}

/** What sits around one lead: its photos and the person's history. Each loads on its own, so one failing never hides the lead. */
export function useLeadContext(lead: CrmLead | null, attempt: number): LeadContext {
  const [context, setContext] = useState<LeadContext>(EMPTY_CONTEXT);
  // By value, so saving a status doesn't load the photos and contact again.
  const id = lead?.id ?? null;
  const email = lead?.email ?? null;
  const recordIds = lead?.gear.map((item) => item.recordId).join('|') ?? '';

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    const patch = (next: Partial<LeadContext>) => { if (!cancelled) setContext((current) => ({ ...current, ...next })); };
    setContext((current) => ({ ...EMPTY_CONTEXT, photos: attempt > 0 ? current.photos : undefined }));
    findContact(email).then((contact) => patch({ contact })).catch(() => patch({ contact: null, contactFailed: true }));
    loadPhotos(recordIds.split('|').filter(Boolean)).then((photos) => patch({ photos })).catch(() => patch({ photos: [], photosFailed: true }));
    return () => { cancelled = true; };
  }, [id, email, recordIds, attempt]);

  return context;
}


import { useEffect, useState } from 'react';
import { crmAppApi } from '@/services/app-api';
import type { CrmContactDetail, CrmDueFollowUp, CrmEmailThread } from '@/services/app-api/crm';
import { getRecordPhotoUrls } from '@/services/recordPhotos';
import { loadPendingReviewQueue, loadTrashQueue, loadUsedGearOperationalRecord } from '@/services/usedGearQueue';
import type { ListingRecord } from '@/types/records';
import { useCrmLeadCountsStore } from '@/stores/crmLeadCountsStore';
import { buildHandLeads, buildLeads, countLeads, LEAD_FIELDS, toGear, type CrmLead } from './leads';
import type { LeadStates } from './leadStatus';
import { loadEmail } from './useEmail';
import { buildThreadLookup, type EmailState } from './waiting';

export interface LeadsData {
  leads: CrmLead[];
  due: CrmDueFollowUp[];
  /** Saved statuses, or null until the app has a leads table. */
  states: LeadStates | null;
  threads: CrmEmailThread[];
  email: EmailState;
}

/** Open and unqualified leads, their saved statuses, and which sellers have a follow-up due. */
async function loadLeads(): Promise<LeadsData> {
  const [pending, trash, due, states, email] = await Promise.all([
    loadPendingReviewQueue(LEAD_FIELDS),
    loadTrashQueue(LEAD_FIELDS),
    crmAppApi.getCrmDueFollowUps().catch(() => [] as CrmDueFollowUp[]),
    crmAppApi.listCrmLeadStates().catch(() => ({ ready: false, rows: [] })),
    loadEmail().catch(() => null),
  ]);
  return {
    leads: [...[...buildLeads(pending, true), ...buildHandLeads(states.rows)].sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)), ...buildLeads(trash, false)],
    due,
    states: states.ready ? new Map(states.rows.map((row) => [row.submissionKey ?? row.id ?? '', row])) : null,
    threads: email?.ready ? email.threads : [],
    email: !email ? 'failed' : email.ready ? 'ready' : 'off',
  };
}

export function useLeads(enabled: boolean, attempt: number): { data: LeadsData | null; failed: boolean } {
  const [data, setData] = useState<LeadsData | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setData(null);
    setFailed(false);
    loadLeads()
      .then((result) => {
        if (cancelled) return;
        setData(result);
        useCrmLeadCountsStore.getState().setCounts(countLeads(result.leads, result.due, new Date(), { states: result.states, threadsFor: buildThreadLookup(result.threads) }));
      })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [enabled, attempt]);

  return { data, failed };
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
  const match = (await crmAppApi.listCrmContacts(wanted)).find((row) => row.email.trim().toLowerCase() === wanted);
  return match ? crmAppApi.getCrmContact(match.id) : null;
}

export const photosOf = (record: ListingRecord): LeadPhoto[] => (
  getRecordPhotoUrls(record, 800).map((url) => ({ url, title: toGear(record).title }))
);

async function loadPhotos(lead: CrmLead): Promise<LeadPhoto[]> {
  return (await Promise.all(lead.gear.map(async (item) => photosOf(await loadUsedGearOperationalRecord(item.recordId))))).flat();
}

/** What sits around one lead: its photos and the person's history. Each loads on its own, so one failing never hides the lead. */
export function useLeadContext(lead: CrmLead | null, attempt: number): LeadContext {
  const [context, setContext] = useState<LeadContext>(EMPTY_CONTEXT);

  useEffect(() => {
    if (!lead) return;
    let cancelled = false;
    const patch = (next: Partial<LeadContext>) => { if (!cancelled) setContext((current) => ({ ...current, ...next })); };
    setContext((current) => ({ ...EMPTY_CONTEXT, photos: attempt > 0 ? current.photos : undefined }));
    findContact(lead.email).then((contact) => patch({ contact })).catch(() => patch({ contact: null, contactFailed: true }));
    loadPhotos(lead).then((photos) => patch({ photos })).catch(() => patch({ photos: [], photosFailed: true }));
    return () => { cancelled = true; };
  }, [lead, attempt]);

  return context;
}


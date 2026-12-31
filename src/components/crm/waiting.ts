/** Signal Path CRM: whose emails belong to a lead or deal (#66), who is waiting on us, and who has gone quiet (#70). */
import type { CrmDeal, CrmEmailThread } from '@/services/app-api/crm';
import type { CrmLead } from './leads';
import type { LeadStates } from './leadStatus';

/** Days with no contact before a lead or deal is "going cold". Ed's number (#70). */
export const COLD_AFTER_DAYS = 10;
/** Still no contact by this day: My day points it out (#70). */
export const NUDGE_AFTER_DAYS = 14;
/** How long the nudge stays up. Older ones are only in Going cold, or hundreds of old leads would bury the new ones. */
const NUDGE_FOR_DAYS = 7;
const DAY_MS = 86_400_000;

export interface ThreadOwner { leadId?: string; dealId?: string; contactId?: string | null; email?: string | null }
/** Every conversation with one person, newest first. */
export type ThreadLookup = (who: ThreadOwner) => CrmEmailThread[];

const emailKey = (value: string | null | undefined): string => (value ?? '').trim().toLowerCase();

/** A conversation belongs to a lead or deal when it is linked to it or to its contact, or came from the same address. */
export function buildThreadLookup(threads: CrmEmailThread[]): ThreadLookup {
  const index = new Map<string, CrmEmailThread[]>();
  const put = (kind: string, value: string | null | undefined, thread: CrmEmailThread) => {
    if (!value) return;
    const list = index.get(`${kind}:${value}`);
    if (list) list.push(thread);
    else index.set(`${kind}:${value}`, [thread]);
  };
  for (const thread of threads) {
    put('lead', thread.leadId, thread);
    put('deal', thread.dealId, thread);
    put('contact', thread.contactId, thread);
    put('email', emailKey(thread.personEmail), thread);
  }
  return ({ leadId, dealId, contactId, email }) => {
    const keys = [`lead:${leadId ?? ''}`, `deal:${dealId ?? ''}`, `contact:${contactId ?? ''}`, `email:${emailKey(email)}`];
    return [...new Set(keys.flatMap((key) => index.get(key) ?? []))].sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
  };
}

/** When the message they are waiting on came in, or null when we wrote last. An archived conversation counts as dealt with. */
export function waitingSince(threads: CrmEmailThread[]): string | null {
  const newest = threads[0];
  return newest && newest.lastDirection === 'in' && !newest.archivedAt ? newest.lastMessageAt : null;
}

function latest(dates: Array<string | null | undefined>): string {
  return dates.filter((date): date is string => Boolean(date) && !Number.isNaN(Date.parse(date ?? ''))).sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? '';
}

/** The last time anything happened with a lead: it came in, we changed its status, logged contact, or someone emailed. */
export function lastLeadContact(lead: CrmLead, states: LeadStates | null, threads: CrmEmailThread[]): string {
  const state = states?.get(lead.id);
  return latest([lead.submittedAt, state?.statusChangedAt, state?.lastContactAt, threads[0]?.lastMessageAt]);
}

export function lastDealContact(deal: CrmDeal, threads: CrmEmailThread[]): string {
  return latest([deal.createdAt, deal.stageChangedAt, deal.lastContactAt, threads[0]?.lastMessageAt]);
}

export function isCold(lastContact: string, now: Date, afterDays = COLD_AFTER_DAYS): boolean {
  return Boolean(lastContact) && now.getTime() - Date.parse(lastContact) >= afterDays * DAY_MS;
}

/** Whole days since the last contact. */
export const daysQuiet = (lastContact: string, now: Date): number => Math.floor((now.getTime() - Date.parse(lastContact)) / DAY_MS);

export const needsNudge = (lastContact: string, now: Date): boolean => isCold(lastContact, now, NUDGE_AFTER_DAYS) && !isCold(lastContact, now, NUDGE_AFTER_DAYS + NUDGE_FOR_DAYS);

/** "ready" with a mailbox, "off" with none connected, "failed" when the emails could not load. */
export type EmailState = 'ready' | 'off' | 'failed';

/** What a waiting list leaves out, so a short list never reads as "all caught up"; null when there is nothing to add. */
export function waitingNote(view: string, email: EmailState): string | null {
  if (view === 'reply') {
    if (email === 'failed') return 'Emails could not load, so this list may be missing people.';
    return email === 'off' ? 'No mailbox is connected yet, so the app can’t tell who is waiting on a reply.' : null;
  }
  if (view !== 'cold') return null;
  const emails = email === 'ready' ? '' : email === 'failed' ? ' Emails could not load, so some of these may have had contact.' : ' Emails don’t count until a mailbox is connected.';
  return `No contact for ${COLD_AFTER_DAYS} days or more, the most recent first.${emails}`;
}

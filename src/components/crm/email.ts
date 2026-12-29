/** Signal Path CRM: email conversations (#62), in place of Zendesk's Communication Center. Until a mailbox is connected the lists are empty and the pages say so. */
import type { CrmEmailThread, CrmMailbox } from '@/services/app-api/crm';
import { formatDay } from './contactDirectory';
import { emptyDeal, type DealDraft } from './pipeline';

export const CRM_EMAIL_PATH = '/crm/email';

export type EmailView = 'inbox' | 'reply' | 'sent' | 'archived';

export const EMAIL_VIEWS: Array<{ value: EmailView; label: string }> = [
  { value: 'inbox', label: 'Inbox' },
  { value: 'reply', label: 'Needs a reply' },
  { value: 'sent', label: 'Sent' },
  { value: 'archived', label: 'Archived' },
];

export const threadPath = (id: string): string => `${CRM_EMAIL_PATH}/${encodeURIComponent(id)}`;

export function parseThreadId(path: string): string | null {
  const match = path.match(/^\/crm\/email\/([^/]+)$/);
  if (!match) return null;
  try { return decodeURIComponent(match[1]); } catch { return null; }
}

/** "Sent" is the conversations we wrote last in; "Needs a reply" is the ones they did. */
export function threadsInView(threads: CrmEmailThread[], view: EmailView): CrmEmailThread[] {
  const newestFirst = [...threads].sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
  if (view === 'archived') return newestFirst.filter((thread) => thread.archivedAt);
  const live = newestFirst.filter((thread) => !thread.archivedAt);
  if (view === 'reply') return live.filter((thread) => thread.lastDirection === 'in');
  return view === 'sent' ? live.filter((thread) => thread.lastDirection === 'out') : live;
}

export function searchThreads(threads: CrmEmailThread[], search: string): CrmEmailThread[] {
  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return threads;
  return threads.filter((thread) => {
    const haystack = [thread.subject, thread.snippet, thread.personName, thread.personEmail, thread.dealTitle].join(' ').toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
}

export const threadPerson = (thread: CrmEmailThread): string => thread.personName ?? thread.personEmail ?? 'Unknown sender';
export const threadSubject = (thread: CrmEmailThread): string => thread.subject?.trim() || 'No subject';

/** The time for today's mail, the date for anything older. */
export function mailTime(at: string, now: Date): string {
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return '';
  return date.toDateString() === now.toDateString() ? date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : formatDay(at);
}

/** Mailboxes that have stopped updating, so nobody trusts a stale inbox. */
export const brokenMailboxes = (mailboxes: CrmMailbox[]): CrmMailbox[] => mailboxes.filter((mailbox) => mailbox.status === 'needs-attention');

export function draftFromThread(thread: CrmEmailThread): DealDraft {
  return { ...emptyDeal('buy'), title: threadSubject(thread), contactId: thread.contactId, contactLabel: thread.personName ?? thread.personEmail ?? '', email: thread.personEmail, source: 'Email' };
}

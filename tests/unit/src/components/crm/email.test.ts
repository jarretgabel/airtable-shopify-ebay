import { describe, expect, it } from 'vitest';
import { isCrmPath } from '@/app/sectionPaths';
import { brokenMailboxes, draftFromThread, mailTime, parseThreadId, searchThreads, threadPath, threadsInView } from '@/components/crm/email';
import type { CrmEmailThread } from '@/services/app-api/crm';

const thread = (id: string, extra: Partial<CrmEmailThread> = {}): CrmEmailThread => ({
  id, mailboxId: 'm1', subject: `Subject ${id}`, snippet: null, personName: null, personEmail: null, contactId: null, dealId: null, dealTitle: null,
  unread: false, lastMessageAt: '2026-12-20T12:00:00Z', lastDirection: 'in', archivedAt: null, ...extra,
});
const ids = (threads: CrmEmailThread[]) => threads.map((item) => item.id);

describe('email', () => {
  const threads = [
    thread('old'), thread('sent', { lastDirection: 'out', lastMessageAt: '2026-12-22T12:00:00Z' }),
    thread('new', { lastMessageAt: '2026-12-24T12:00:00Z', personName: 'Pat Lee' }), thread('done', { archivedAt: '2026-12-23T12:00:00Z' }),
  ];

  it('sorts conversations into views, newest first', () => {
    expect(ids(threadsInView(threads, 'inbox'))).toEqual(['new', 'sent', 'old']);
    expect(ids(threadsInView(threads, 'reply'))).toEqual(['new', 'old']);
    expect(ids(threadsInView(threads, 'sent'))).toEqual(['sent']);
    expect(ids(threadsInView(threads, 'archived'))).toEqual(['done']);
  });

  it('searches people and subjects', () => {
    expect(ids(searchThreads(threads, 'pat subject'))).toEqual(['new']);
    expect(searchThreads(threads, ' ')).toHaveLength(4);
  });

  it('gives each conversation an address inside the CRM', () => {
    expect(parseThreadId(threadPath('a/b'))).toBe('a/b');
    expect(parseThreadId('/crm/email')).toBeNull();
    expect(isCrmPath('/crm/email')).toBe(true);
    expect(isCrmPath('/crm/email/t1')).toBe(true);
  });

  it('starts a deal from a conversation, and names mailboxes that stopped', () => {
    expect(draftFromThread(thread('a', { personName: 'Pat Lee', contactId: 'c1', subject: ' ' }))).toMatchObject({ track: 'buy', title: 'No subject', contactId: 'c1', contactLabel: 'Pat Lee', source: 'Email' });
    const box = { id: 'm1', address: 'a@example.com', label: null, lastSyncedAt: null };
    expect(brokenMailboxes([{ ...box, status: 'connected' }, { ...box, id: 'm2', status: 'needs-attention' }]).map((item) => item.id)).toEqual(['m2']);
  });

  it('shows a time today and a date before that', () => {
    const now = new Date(2026, 11, 25, 15);
    expect(mailTime(new Date(2026, 11, 25, 9, 5).toISOString(), now)).toBe('9:05 AM');
    expect(mailTime(new Date(2026, 11, 24, 9, 5).toISOString(), now)).toBe('Dec 24, 2026');
  });
});

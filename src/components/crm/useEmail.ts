import { useCallback, useEffect, useState } from 'react';
import { crmAppApi } from '@/services/app-api';
import type { CrmEmailMessage, CrmEmailThread, CrmMailbox } from '@/services/app-api/crm';
import { withSaved } from './withSaved';

export interface EmailData { ready: boolean; mailboxes: CrmMailbox[]; threads: CrmEmailThread[] }

export async function loadEmail(): Promise<EmailData> {
  const [mailboxes, threads] = await Promise.all([crmAppApi.listCrmMailboxes(), crmAppApi.listCrmEmailThreads()]);
  return { ready: mailboxes.ready && threads.ready && mailboxes.rows.length > 0, mailboxes: mailboxes.rows, threads: threads.rows };
}

/** The conversation list. `ready` is false until the app has the email tables and at least one mailbox. */
export function useEmail(enabled: boolean, attempt: number): { data: EmailData | null; failed: boolean; showSaved: (thread: CrmEmailThread) => void } {
  const [data, setData] = useState<EmailData | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setData(null);
    setFailed(false);
    loadEmail()
      .then((result) => { if (!cancelled) setData(result); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [enabled, attempt]);

  const showSaved = useCallback((thread: CrmEmailThread) => setData((current) => current && { ...current, threads: withSaved(current.threads, thread) }), []);

  return { data, failed, showSaved };
}

/** One conversation's messages, oldest first; undefined while loading, null when they could not load. */
export function useEmailMessages(threadId: string | null, attempt: number): CrmEmailMessage[] | null | undefined {
  const [loaded, setLoaded] = useState<{ id: string; messages: CrmEmailMessage[] | null } | null>(null);

  useEffect(() => {
    if (!threadId) return;
    let cancelled = false;
    setLoaded(null);
    crmAppApi.listCrmEmailMessages(threadId)
      .then((messages) => { if (!cancelled) setLoaded({ id: threadId, messages: [...messages].sort((a, b) => a.sentAt.localeCompare(b.sentAt)) }); })
      .catch(() => { if (!cancelled) setLoaded({ id: threadId, messages: null }); });
    return () => { cancelled = true; };
  }, [threadId, attempt]);

  return loaded?.id === threadId ? loaded?.messages : undefined;
}

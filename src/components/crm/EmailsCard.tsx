import { useState } from 'react';
import type { CrmEmailThread } from '@/services/app-api/crm';
import { mailTime, threadPerson, threadSubject } from './email';
import { LeadCard } from './leadParts';
import { waitingSince, type EmailState } from './waiting';

const SHOWN = 5;

/** The customer's email conversations on their lead or deal page (#66), newest first. */
export function EmailsCard({ threads, state, onOpen }: { threads: CrmEmailThread[]; state: EmailState | undefined; onOpen: (id: string) => void }) {
  const [all, setAll] = useState(false);
  const now = new Date();
  const quiet = state === undefined ? 'Loading emails…'
    : state === 'failed' ? 'Emails could not load. Reload the page to try again.'
      : state === 'off' ? 'No mailbox is connected yet. Once one is, their emails show here.'
        : threads.length === 0 ? 'No emails with this person.' : null;
  return (
    <LeadCard
      title={threads.length ? `Emails (${threads.length})` : 'Emails'}
      flush={!quiet}
      aside={waitingSince(threads) ? <span className="rounded-full border border-[var(--chip-warning-border)] bg-[var(--chip-warning-bg)] px-2 py-0.5 text-[0.7rem] font-semibold text-[var(--chip-warning-ink)]">Needs a reply</span> : null}
    >
      {quiet ? <p className="m-0 text-sm text-[var(--muted)]">{quiet}</p> : (
        <>
          <ul className="m-0 list-none divide-y divide-[var(--line)] p-0">
            {(all ? threads : threads.slice(0, SHOWN)).map((thread) => (
              <li key={thread.id}>
                <button type="button" onClick={() => onOpen(thread.id)} aria-label={`Open email: ${threadSubject(thread)}`} className="block w-full px-5 py-3 text-left transition hover:bg-[var(--accent-soft-bg)]">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 truncate text-sm font-semibold text-[var(--ink)]">{threadSubject(thread)}</span>
                    <span className="shrink-0 text-xs text-[var(--muted)]">{mailTime(thread.lastMessageAt, now)}</span>
                  </span>
                  <span className="block truncate text-sm text-[var(--muted)]">{thread.lastDirection === 'out' ? 'Us' : threadPerson(thread)}: {thread.snippet ?? 'No text'}</span>
                  {thread.archivedAt ? <span className="text-xs text-[var(--muted)]">Archived</span> : null}
                </button>
              </li>
            ))}
          </ul>
          {!all && threads.length > SHOWN ? <button type="button" onClick={() => setAll(true)} className="w-full border-t border-[var(--line)] px-5 py-3 text-sm font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft-bg)]">Show all {threads.length}</button> : null}
        </>
      )}
    </LeadCard>
  );
}

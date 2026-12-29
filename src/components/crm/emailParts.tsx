import { useState } from 'react';
import type { CrmEmailMessage, CrmEmailThread } from '@/services/app-api/crm';
import { crmAppApi } from '@/services/app-api';
import { DealFormDrawer } from './DealForm';
import { draftFromThread, mailTime, threadPerson, threadSubject } from './email';
import { LeadCard, ReplyCard } from './leadParts';
import { LoadError, PanelMessage } from './pageParts';
import { newDealInput } from './pipeline';
import { useSave } from './useSave';

const linkButton = 'rounded-lg border border-[var(--line)] px-3 py-1.5 text-sm font-semibold text-[var(--ink)] hover:border-[var(--accent)] disabled:opacity-60';

export function ThreadList({ threads, currentId, now, onOpen }: { threads: CrmEmailThread[]; currentId: string | null; now: Date; onOpen: (thread: CrmEmailThread) => void }) {
  return (
    <ul className="m-0 list-none divide-y divide-[var(--line)] overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-0">
      {threads.map((thread) => (
        <li key={thread.id}>
          <button
            type="button"
            onClick={() => onOpen(thread)}
            aria-current={thread.id === currentId ? 'true' : undefined}
            aria-label={`${thread.unread ? 'Unread: ' : ''}${threadSubject(thread)}, from ${threadPerson(thread)}`}
            className={`relative block w-full py-3 pl-7 pr-4 text-left transition hover:bg-[var(--accent-soft-bg)] ${thread.id === currentId ? 'bg-[var(--accent-soft-bg)]' : ''}`}
          >
            {thread.unread ? <span className="absolute left-3 top-[1.15rem] h-2 w-2 rounded-full bg-[var(--accent)]" aria-hidden="true" /> : null}
            <span className="flex items-baseline justify-between gap-3">
              <span className={`min-w-0 truncate text-sm text-[var(--ink)] ${thread.unread ? 'font-bold' : 'font-semibold'}`}>{threadPerson(thread)}</span>
              <span className="shrink-0 text-xs text-[var(--muted)]">{mailTime(thread.lastMessageAt, now)}</span>
            </span>
            <span className="block truncate text-sm text-[var(--ink)]">{threadSubject(thread)}</span>
            <span className="block truncate text-xs text-[var(--muted)]">{thread.lastDirection === 'out' ? 'You: ' : ''}{thread.snippet ?? ''}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function Message({ message, now }: { message: CrmEmailMessage; now: Date }) {
  const out = message.direction === 'out';
  return (
    <li className={`min-w-0 rounded-xl border px-4 py-3.5 ${out ? 'border-[var(--accent)] bg-[var(--accent-soft-bg)]' : 'border-[var(--line)] bg-[var(--bg)]'}`}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="m-0 min-w-0 truncate text-sm font-semibold text-[var(--ink)]">{message.fromName ?? message.fromAddress ?? 'Unknown sender'}</p>
        <span className="shrink-0 text-xs text-[var(--muted)]">{mailTime(message.sentAt, now)}</span>
      </div>
      <p className="m-0 truncate text-xs text-[var(--muted)]">to {[...message.to, ...message.cc].join(', ')}</p>
      <p className="m-0 mt-3 whitespace-pre-line text-sm leading-relaxed text-[var(--ink)] [overflow-wrap:anywhere]">{message.body ?? 'This message has no text.'}</p>
      {message.attachments.length ? (
        <ul className="m-0 mt-3 flex list-none flex-wrap gap-1.5 p-0" aria-label="Attachments">
          {message.attachments.map((file) => <li key={file.id} className="max-w-full truncate rounded-lg border border-[var(--line)] bg-[var(--panel)] px-2.5 py-1 text-xs text-[var(--ink)]">{file.filename}</li>)}
        </ul>
      ) : null}
    </li>
  );
}

/** One conversation: who and what it is about, every message, and a reply from a saved reply. */
export function Conversation({ thread, messages, now, currentUserName, onRetry, onSaved, onLeave, onOpenContact, onOpenDeal }: {
  thread: CrmEmailThread; messages: CrmEmailMessage[] | null | undefined; now: Date; currentUserName?: string;
  onRetry: () => void; onSaved: (thread: CrmEmailThread) => void; /** Back to the list. */ onLeave: () => void; onOpenContact: (id: string) => void; onOpenDeal: (id: string) => void;
}) {
  const [converting, setConverting] = useState(false);
  const { saving, error, run } = useSave();
  const { contactId, dealId } = thread;
  const mark = (changes: { archived?: boolean; unread?: boolean }) => run(async () => onSaved(await crmAppApi.updateCrmEmailThread(thread.id, changes)));
  /** The deal is saved first. If only the link fails, the deal still opens, and it finds this conversation by email address. */
  const makeDeal = async (input: ReturnType<typeof newDealInput>) => {
    const deal = await crmAppApi.addCrmDeal(input);
    await crmAppApi.updateCrmEmailThread(thread.id, { dealId: deal.id }).then(onSaved).catch(() => undefined);
    onOpenDeal(deal.id);
  };
  return (
    <div className="min-w-0 space-y-5">
      <LeadCard title={threadPerson(thread)}>
        <h3 data-own-color className="font-display m-0 text-[1.5rem] font-normal leading-tight text-[var(--ink)] [overflow-wrap:anywhere]">{threadSubject(thread)}</h3>
        <div className="mt-3 flex flex-wrap gap-2">
          {contactId ? <button type="button" onClick={() => onOpenContact(contactId)} className={linkButton}>Open contact</button> : null}
          {dealId ? <button type="button" onClick={() => onOpenDeal(dealId)} className={`${linkButton} max-w-full truncate`}>Deal: {thread.dealTitle ?? 'open'}</button>
            : <button type="button" onClick={() => setConverting(true)} className={linkButton}>Make a deal</button>}
          <button type="button" disabled={saving} onClick={() => mark({ archived: !thread.archivedAt })} className={linkButton}>{thread.archivedAt ? 'Move to inbox' : 'Archive'}</button>
          <button type="button" disabled={saving} onClick={async () => { if (await mark({ unread: true })) onLeave(); }} className={linkButton}>Mark unread</button>
        </div>
        {error ? <p role="alert" className="m-0 mt-3 text-sm text-[var(--chip-warning-ink)]">{error}</p> : null}
        <div className="mt-5">
          {messages === undefined ? <p className="m-0 text-sm text-[var(--muted)]">Loading messages…</p>
            : messages === null ? <LoadError message="These messages could not load. Try again in a moment." onRetry={onRetry} />
              : messages.length === 0 ? <PanelMessage>No messages here.</PanelMessage>
                : <ol className="m-0 list-none space-y-3 p-0">{messages.map((message) => <Message key={message.id} message={message} now={now} />)}</ol>}
        </div>
      </LeadCard>
      <ReplyCard key={thread.id} to={thread.personEmail} name={thread.personName} item={thread.dealTitle ?? threadSubject(thread)} currentUserName={currentUserName} startWith={thread.dealId ? 'offer-follow-up' : undefined} />
      {converting ? <DealFormDrawer title="New deal" subtitle={`From ${threadPerson(thread)}'s email`} initial={draftFromThread(thread)} onSave={(draft) => makeDeal(newDealInput(draft))} onClose={() => setConverting(false)} /> : null}
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { hasFullAccessRole } from '@/auth/roleAccess';
import { AppPageLayout } from '@/components/app/AppPageLayout';
import { WorkflowPageHeader } from '@/components/app/WorkflowPageHeader';
import { crmAppApi } from '@/services/app-api';
import type { UserRole } from '@/stores/auth/authTypes';
import { dealPath } from './deals';
import { brokenMailboxes, CRM_EMAIL_PATH, EMAIL_VIEWS, searchThreads, threadPath, threadsInView, type EmailView } from './email';
import { Conversation, ThreadList } from './emailParts';
import { FilterChips, LoadError, NotReadyNote, NotSetUp, PanelMessage, PrimaryButton, SearchBox, Toolbar } from './pageParts';
import { ReplyPickerDrawer } from './SavedRepliesPage';
import { useEmail, useEmailMessages } from './useEmail';

/** Signal Path CRM: the shared mailbox. The list and the conversation sit side by side on a computer, one at a time on a phone. */
export function EmailPage({ currentUserRole, currentUserName, threadId }: { currentUserRole: UserRole; currentUserName?: string; threadId: string | null }) {
  const fullAccess = hasFullAccessRole(currentUserRole);
  const navigate = useNavigate();
  const now = useMemo(() => new Date(), []);
  const [attempt, setAttempt] = useState(0);
  const [messageAttempt, setMessageAttempt] = useState(0);
  const [view, setView] = useState<EmailView>('inbox');
  const [search, setSearch] = useState('');
  const [writing, setWriting] = useState(false);
  const { data, failed, showSaved } = useEmail(fullAccess, attempt);
  const thread = data?.threads.find((item) => item.id === threadId) ?? null;
  const messages = useEmailMessages(thread?.id ?? null, messageAttempt);

  // Opening a conversation marks it read, once per visit, so "Mark unread" holds. If that fails the dot just stays.
  const openedId = useRef<string | null>(null);
  const loadedId = thread?.id ?? null;
  const unread = thread?.unread ?? false;
  useEffect(() => {
    if (openedId.current === loadedId) return;
    openedId.current = loadedId;
    if (loadedId && unread) crmAppApi.updateCrmEmailThread(loadedId, { unread: false }).then(showSaved).catch(() => undefined);
  }, [loadedId, unread, showSaved]);

  if (!fullAccess) {
    return <AppPageLayout><WorkflowPageHeader eyebrow="CRM" title="Email" /><PanelMessage>Email is limited to admin, owner and developer accounts.</PanelMessage></AppPageLayout>;
  }

  const threads = data?.threads ?? [];
  const shown = searchThreads(threadsInView(threads, view), search);
  const waiting = threadsInView(threads, 'reply').length;
  const broken = brokenMailboxes(data?.mailboxes ?? []);

  return (
    <AppPageLayout>
      <div className={threadId ? 'hidden lg:block' : ''}>
        <WorkflowPageHeader eyebrow="CRM" title="Email" detail={data?.ready ? `${waiting} waiting on a reply` : undefined} actions={<PrimaryButton onClick={() => setWriting(true)}>+ New email</PrimaryButton>} />
      </div>

      {failed ? <LoadError message="Email could not load. The database may be busy; try again in a moment." onRetry={() => setAttempt((value) => value + 1)} />
        : !data ? <PanelMessage>Loading email…</PanelMessage>
          : !data.ready ? (
            <NotSetUp title="No mailbox is connected yet">
              <p className="m-0">Once one is, every email with a customer shows here beside their gear and their deal, and you can answer from a saved reply.</p>
              <p className="m-0 mt-3">It needs Adam&apos;s OK for Signal Path to read a mailbox.</p>
            </NotSetUp>
          ) : (
            <>
              {broken.length ? <NotReadyNote>{broken.map((mailbox) => mailbox.address).join(', ')} stopped updating. New email may be missing until it is reconnected.</NotReadyNote> : null}
              <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[21rem_minmax(0,1fr)]">
                <div className={`min-w-0 space-y-3 ${threadId ? 'hidden lg:block' : ''}`}>
                  <Toolbar>
                    <SearchBox label="Search email" value={search} onChange={setSearch} placeholder="Search email" />
                    <FilterChips label="Mail view" options={EMAIL_VIEWS} value={view} onChange={setView} />
                  </Toolbar>
                  {shown.length ? <ThreadList threads={shown} currentId={threadId} now={now} onOpen={(item) => navigate(threadPath(item.id))} />
                    : <PanelMessage>{search.trim() ? 'No email matches that search.' : 'Nothing here.'}</PanelMessage>}
                </div>
                <div className={`min-w-0 space-y-4 ${threadId ? '' : 'hidden lg:block'}`}>
                  {threadId ? <button type="button" onClick={() => navigate(CRM_EMAIL_PATH)} className="inline-flex w-fit items-center gap-1.5 text-sm font-semibold text-[var(--muted)] hover:text-[var(--ink)] lg:hidden"><span aria-hidden="true">←</span> Email</button> : null}
                  {thread ? (
                    <Conversation key={thread.id} thread={thread} messages={messages} now={now} currentUserName={currentUserName} onRetry={() => setMessageAttempt((value) => value + 1)} onSaved={showSaved} onLeave={() => navigate(CRM_EMAIL_PATH)} onOpenContact={(id) => navigate(`/crm/contacts/${encodeURIComponent(id)}`)} onOpenDeal={(id) => navigate(dealPath(id))} />
                  ) : <PanelMessage>{threadId ? 'This conversation was not found.' : 'Pick a conversation to read it.'}</PanelMessage>}
                </div>
              </div>
            </>
          )}

      {writing ? <ReplyPickerDrawer to={null} values={{ my_name: currentUserName ?? '' }} subtitle="Opens in your own email" onClose={() => setWriting(false)} /> : null}
    </AppPageLayout>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { hasFullAccessRole } from '@/auth/roleAccess';
import { AppPageLayout } from '@/components/app/AppPageLayout';
import { WorkflowPageHeader } from '@/components/app/WorkflowPageHeader';
import { crmAppApi } from '@/services/app-api';
import type { CrmMailbox, CrmOption, MailboxStatus } from '@/services/app-api/crm';
import type { UserRole } from '@/stores/auth/authTypes';
import { ListDrawer, TimingDrawer, type SaveList } from './CrmSettingsForms';
import { settingsLists, stageTimings, type SettingsList } from './crmSettings';
import { LeadCard } from './leadParts';
import { LoadError, NotReadyNote, PanelMessage } from './pageParts';
import { STAGE_LABELS } from './pipeline';
import { CRM_REPLIES_PATH, STARTER_REPLIES } from './savedReplies';

const MAILBOX_LABELS: Record<MailboxStatus, string> = { connected: 'Connected', 'needs-attention': 'Stopped updating', off: 'Off' };
const editClass = 'text-xs font-semibold text-[var(--accent)] hover:underline';

type Drawer = { list: SettingsList } | 'timing' | null;

/** Signal Path CRM: the lists, timing and mailboxes the rest of the CRM uses. */
export function CrmSettingsPage({ currentUserRole }: { currentUserRole: UserRole }) {
  const fullAccess = hasFullAccessRole(currentUserRole);
  const navigate = useNavigate();
  const [attempt, setAttempt] = useState(0);
  const [data, setData] = useState<{ ready: boolean; options: CrmOption[]; mailboxes: CrmMailbox[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [drawer, setDrawer] = useState<Drawer>(null);
  const close = useCallback(() => setDrawer(null), []);

  useEffect(() => {
    if (!fullAccess) return;
    let cancelled = false;
    setData(null);
    setFailed(false);
    Promise.all([crmAppApi.listCrmOptions(), crmAppApi.listCrmMailboxes()])
      .then(([options, mailboxes]) => { if (!cancelled) setData({ ready: options.ready, options: options.rows, mailboxes: mailboxes.rows }); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [fullAccess, attempt]);

  if (!fullAccess) {
    return <AppPageLayout><WorkflowPageHeader eyebrow="CRM" title="CRM settings" /><PanelMessage>CRM settings are limited to admin, owner and developer accounts.</PanelMessage></AppPageLayout>;
  }

  const save: SaveList = async (kind, entries) => {
    const options = await crmAppApi.saveCrmOptions(kind, entries);
    setData((current) => current && { ...current, ready: true, options });
    close();
  };
  const lists = settingsLists(data?.options ?? []);
  const timings = stageTimings(data?.options ?? []);

  return (
    <AppPageLayout>
      <WorkflowPageHeader eyebrow="CRM" title="CRM settings" />
      {failed ? <LoadError message="CRM settings could not load. The database may be busy; try again in a moment." onRetry={() => setAttempt((value) => value + 1)} />
        : !data ? <PanelMessage>Loading settings…</PanelMessage>
          : (
            <>
              {data.ready ? null : <NotReadyNote>These are the built-in lists. You can try the forms, but changes can&apos;t be saved until the database has a settings table.</NotReadyNote>}
              <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-2">
                {lists.map((list) => (
                  <LeadCard key={list.kind} title={list.title} aside={<button type="button" aria-label={`Edit ${list.title}`} onClick={() => setDrawer({ list })} className={editClass}>Edit</button>}>
                    <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
                      {list.values.map((value) => <li key={value} className="rounded-full border border-[var(--chip-neutral-border)] bg-[var(--chip-neutral-bg)] px-2.5 py-1 text-xs text-[var(--chip-neutral-ink)]">{value}</li>)}
                    </ul>
                  </LeadCard>
                ))}
                <LeadCard title="Follow-up timing" aside={<button type="button" aria-label="Edit follow-up timing" onClick={() => setDrawer('timing')} className={editClass}>Edit</button>}>
                  <p className="m-0 mb-3 text-sm text-[var(--muted)]">A deal is flagged after this many days in a stage.</p>
                  <dl className="m-0 grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2 text-sm">
                    {timings.map(({ stage, days }) => (
                      <div key={stage} className="contents"><dt className="text-[var(--ink)]">{STAGE_LABELS[stage]}</dt><dd className="m-0 text-right tabular-nums text-[var(--ink)]">{days} {days === 1 ? 'day' : 'days'}</dd></div>
                    ))}
                  </dl>
                </LeadCard>
                <div className="min-w-0 space-y-5">
                  <LeadCard title="Mailboxes">
                    {data.mailboxes.length ? (
                      <ul className="m-0 list-none space-y-2.5 p-0">
                        {data.mailboxes.map((mailbox) => (
                          <li key={mailbox.id} className="flex items-baseline justify-between gap-3 text-sm">
                            <span className="min-w-0 truncate text-[var(--ink)]">{mailbox.address}</span>
                            <span className={`shrink-0 text-xs ${mailbox.status === 'needs-attention' ? 'font-semibold text-[var(--chip-warning-ink)]' : 'text-[var(--muted)]'}`}>{MAILBOX_LABELS[mailbox.status]}</span>
                          </li>
                        ))}
                      </ul>
                    ) : <p className="m-0 text-sm text-[var(--muted)]">None connected. Reading a mailbox needs Adam&apos;s OK first.</p>}
                  </LeadCard>
                  <LeadCard title="Saved replies" aside={<button type="button" onClick={() => navigate(CRM_REPLIES_PATH)} className={editClass}>Open</button>}>
                    <p className="m-0 text-sm text-[var(--muted)]">{STARTER_REPLIES.length} starter replies, edited on their own page.</p>
                  </LeadCard>
                </div>
              </div>
            </>
          )}
      {drawer === 'timing' ? <TimingDrawer timings={timings} onSave={save} onClose={close} /> : drawer ? <ListDrawer list={drawer.list} onSave={save} onClose={close} /> : null}
    </AppPageLayout>
  );
}

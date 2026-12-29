import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { hasFullAccessRole } from '@/auth/roleAccess';
import { AppPageLayout } from '@/components/app/AppPageLayout';
import { WorkflowPageHeader } from '@/components/app/WorkflowPageHeader';
import { crmAppApi } from '@/services/app-api';
import type { CrmInquiryInput } from '@/services/app-api/crm';
import type { UserRole } from '@/stores/auth/authTypes';
import { CrmDrawer } from './CrmDrawer';
import { ProfileDrawer } from './ContactProfileForm';
import { formatDay } from './contactDirectory';
import { formatPhone } from './contactProfile';
import { DealFormDrawer } from './DealForm';
import { dealPath } from './deals';
import {
  CHANNEL_LABELS, countByStatus, filterInquiries, INQUIRY_CHANNELS, isLate, profileFromInquiry, senderLabel, STATUS_LABELS, waitingLabel,
  type CrmInquiry, type InboxFilter, type InquiryChannel, type InquiryStatus,
} from './inbox';
import { LogInquiryDrawer } from './LogInquiryDrawer';
import { draftFromInquiry, newDealInput } from './pipeline';
import { ReplyPickerDrawer } from './SavedRepliesPage';
import { firstNameOf } from './savedReplies';
import { useSave } from './useSave';
import { withSaved } from './withSaved';

const STATUS_FILTERS: Array<{ key: InboxFilter; label: string }> = [
  { key: 'open', label: 'Open' },
  { key: 'answered', label: 'Answered' },
  { key: 'closed', label: 'Closed' },
  { key: 'all', label: 'All' },
];

const CHANNEL_CHIP: Record<InquiryChannel, string> = {
  ebay: 'border-[var(--accent)] bg-[var(--accent-soft-bg)] text-[var(--accent)]',
  shopify: 'border-[var(--chip-success-border)] bg-[var(--chip-success-bg)] text-[var(--chip-success-ink)]',
  email: 'border-[var(--chip-neutral-border)] bg-[var(--chip-neutral-bg)] text-[var(--chip-neutral-ink)]',
  phone: 'border-[var(--chip-warning-border)] bg-[var(--chip-warning-bg)] text-[var(--chip-warning-ink)]',
  web: 'border-[var(--chip-neutral-border)] bg-[var(--chip-neutral-bg)] text-[var(--chip-neutral-ink)]',
  other: 'border-[var(--chip-neutral-border)] bg-[var(--chip-neutral-bg)] text-[var(--chip-neutral-ink)]',
};

function ChannelChip({ channel }: { channel: InquiryChannel }) {
  return <span className={`inline-flex whitespace-nowrap rounded-full border px-2 py-0.5 text-[0.7rem] font-semibold ${CHANNEL_CHIP[channel]}`}>{CHANNEL_LABELS[channel]}</span>;
}

type Drawer =
  | { mode: 'view'; inquiry: CrmInquiry }
  | { mode: 'contact'; inquiry: CrmInquiry }
  | { mode: 'deal'; inquiry: CrmInquiry }
  | { mode: 'reply'; inquiry: CrmInquiry }
  | { mode: 'log' }
  | null;

/** Signal Path CRM: open questions from every channel in one list. The team logs them by hand until channels are connected. */
export function InboxPage({ currentUserRole, currentUserName }: { currentUserRole: UserRole; currentUserName?: string }) {
  const fullAccess = hasFullAccessRole(currentUserRole);
  const navigate = useNavigate();
  const [state, setState] = useState<{ ready: boolean; inquiries: CrmInquiry[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<InboxFilter>('open');
  const [channel, setChannel] = useState<InquiryChannel | 'all'>('all');
  const [search, setSearch] = useState('');
  const [drawer, setDrawer] = useState<Drawer>(null);
  const now = useMemo(() => new Date(), []);

  useEffect(() => {
    if (!fullAccess) return;
    let cancelled = false;
    setError(null);
    setState(null);
    crmAppApi.listCrmInquiries()
      .then((result) => { if (!cancelled) setState(result); })
      .catch(() => { if (!cancelled) setError('The inbox could not load. The database may be busy; try again in a moment.'); });
    return () => { cancelled = true; };
  }, [attempt, fullAccess]);

  const inquiries = useMemo(() => state?.inquiries ?? [], [state]);
  const counts = useMemo(() => countByStatus(inquiries), [inquiries]);
  const shown = useMemo(() => filterInquiries(inquiries, status, channel, search), [inquiries, status, channel, search]);
  const lateCount = useMemo(() => inquiries.filter((inquiry) => isLate(inquiry, now)).length, [inquiries, now]);
  const close = useCallback(() => setDrawer(null), []);
  const saved = (inquiry: CrmInquiry) => { setState((current) => ({ ready: true, inquiries: withSaved(current?.inquiries ?? [], inquiry) })); setDrawer(null); };
  const log = async (input: CrmInquiryInput) => saved(await crmAppApi.addCrmInquiry(input));

  const logButton = (
    <button type="button" onClick={() => setDrawer({ mode: 'log' })} className="inline-flex items-center rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-sm font-semibold text-[var(--accent-ink)] hover:brightness-110">
      + Log a question
    </button>
  );

  if (!fullAccess) {
    return (
      <AppPageLayout>
        <WorkflowPageHeader eyebrow="CRM" title="Inbox" />
        <p className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-5 py-10 text-center text-sm text-[var(--muted)]">The inbox is limited to admin, owner and developer accounts.</p>
      </AppPageLayout>
    );
  }

  const detail = state?.ready ? `${counts.open} open${lateCount ? ` · ${lateCount} waiting over a day` : ''}` : undefined;

  return (
    <AppPageLayout>
      <WorkflowPageHeader eyebrow="CRM" title="Inbox" detail={detail} actions={logButton} />

      {error ? (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-5 py-10 text-center text-sm text-[var(--muted)]">
          <p className="m-0">{error}</p>
          <button type="button" onClick={() => setAttempt((n) => n + 1)} className="mt-4 rounded-lg border border-[var(--line)] px-4 py-2 font-semibold text-[var(--ink)] hover:border-[var(--accent)]">Try again</button>
        </div>
      ) : state === null ? (
        <p className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-5 py-10 text-center text-sm text-[var(--muted)]">Loading the inbox…</p>
      ) : !state.ready || inquiries.length === 0 ? (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-5 py-12 text-center">
          <span className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-full bg-[var(--accent-soft-bg)] text-[var(--accent)]" aria-hidden="true">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 12h-6l-2 3h-4l-2-3H2" /><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" /></svg>
          </span>
          <h3 data-own-color className="mb-1 mt-3 font-display text-xl text-[var(--ink)]">{state.ready ? 'Inbox zero' : 'Nothing comes in yet'}</h3>
          <p className="mx-auto my-0 max-w-md text-sm text-[var(--muted)]">
            {state.ready
              ? 'No questions logged yet. eBay, Shopify, email and the website aren\'t connected, so log the ones you take by phone or in person.'
              : 'The Inbox needs the latest database update (Jarret), so saving won\'t work yet.'}
          </p>
          <ul className="mx-auto mt-4 flex max-w-md list-none flex-wrap justify-center gap-1.5 p-0" aria-label="Where questions will come from">
            {INQUIRY_CHANNELS.filter((key) => key !== 'other').map((key) => <li key={key}><ChannelChip channel={key} /></li>)}
          </ul>
          <button type="button" onClick={() => setDrawer({ mode: 'log' })} className="mt-5 rounded-lg border border-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft-bg)]">+ Log a question</button>
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-3 rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-3 lg:flex-row lg:items-center">
            <label className="flex min-w-0 flex-1 lg:min-w-[14rem] items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 focus-within:border-[var(--accent)]">
              <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-[var(--muted)]" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
              <input type="search" aria-label="Search questions" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search questions, senders or items" className="min-w-0 flex-1 bg-transparent text-sm text-[var(--ink)] outline-none placeholder:text-[var(--muted)]" />
            </label>
            <div role="tablist" aria-label="Status" className="flex flex-wrap gap-1.5">
              {STATUS_FILTERS.map(({ key, label }) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={status === key}
                  onClick={() => setStatus(key)}
                  className={`rounded-full border px-3 py-1 text-sm font-semibold transition ${status === key ? 'border-[var(--accent)] bg-[var(--accent-soft-bg)] text-[var(--accent)]' : 'border-[var(--line)] text-[var(--muted)] hover:text-[var(--ink)]'}`}
                >
                  {label} <span className="font-normal opacity-70">{counts[key]}</span>
                </button>
              ))}
            </div>
            <select aria-label="Channel" value={channel} onChange={(event) => setChannel(event.target.value as InquiryChannel | 'all')} className="rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-1.5 text-sm text-[var(--ink)]">
              <option value="all">All channels</option>
              {INQUIRY_CHANNELS.map((key) => <option key={key} value={key}>{CHANNEL_LABELS[key]}</option>)}
            </select>
          </div>

          {shown.length === 0 ? (
            <p className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-5 py-10 text-center text-sm text-[var(--muted)]">No questions match.</p>
          ) : (
            <ul className="m-0 list-none divide-y divide-[var(--line)] overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-0">
              {shown.map((inquiry) => {
                const late = isLate(inquiry, now);
                return (
                  <li key={inquiry.id}>
                    <button type="button" onClick={() => setDrawer({ mode: 'view', inquiry })} aria-label={`Open question from ${senderLabel(inquiry)}`} className="flex w-full items-start gap-3 px-4 py-3 text-left transition hover:bg-[var(--accent-soft-bg)]">
                      <span className={`mt-1.5 inline-block h-2 w-2 shrink-0 rounded-full ${inquiry.status === 'open' ? (late ? 'bg-[var(--chip-warning-ink)]' : 'bg-[var(--accent)]') : 'bg-transparent'}`} aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className={`truncate text-sm ${inquiry.status === 'open' ? 'font-semibold' : ''} text-[var(--ink)]`}>{senderLabel(inquiry)}</span>
                          <ChannelChip channel={inquiry.channel} />
                        </span>
                        <span className="mt-0.5 block truncate text-sm text-[var(--ink)] opacity-85">{inquiry.subject ?? inquiry.itemLabel ?? 'No subject'}</span>
                        {inquiry.message ? <span className="mt-0.5 block truncate text-xs text-[var(--muted)]">{inquiry.message}</span> : null}
                      </span>
                      <span className={`shrink-0 text-xs ${late ? 'font-semibold text-[var(--chip-warning-ink)]' : 'text-[var(--muted)]'}`}>{waitingLabel(inquiry.receivedAt, now)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      <p className="m-0 text-xs text-[var(--muted)]">Questions are logged by hand until eBay, Shopify and email are connected. Make contact opens the form, but it doesn't save yet.</p>

      {drawer?.mode === 'view' ? (
        <InquiryPanel
          inquiry={drawer.inquiry}
          now={now}
          onClose={close}
          onSaved={saved}
          onMakeContact={() => setDrawer({ mode: 'contact', inquiry: drawer.inquiry })}
          onMakeDeal={() => setDrawer({ mode: 'deal', inquiry: drawer.inquiry })}
          onReply={() => setDrawer({ mode: 'reply', inquiry: drawer.inquiry })}
        />
      ) : null}
      {drawer?.mode === 'contact' ? <ProfileDrawer title="New contact" subtitle={`From a ${CHANNEL_LABELS[drawer.inquiry.channel]} question`} initial={profileFromInquiry(drawer.inquiry)} onClose={close} /> : null}
      {drawer?.mode === 'deal' ? <DealFormDrawer title="New deal" subtitle={`From a ${CHANNEL_LABELS[drawer.inquiry.channel]} question`} initial={draftFromInquiry(drawer.inquiry)} onSave={async (draft) => navigate(dealPath((await crmAppApi.addCrmDeal(newDealInput(draft))).id))} onClose={close} /> : null}
      {drawer?.mode === 'reply' ? (
        <ReplyPickerDrawer
          to={drawer.inquiry.fromEmail}
          subtitle={`To ${senderLabel(drawer.inquiry)}`}
          values={{ first_name: firstNameOf(drawer.inquiry.contactName ?? drawer.inquiry.fromName), item: drawer.inquiry.itemLabel, my_name: currentUserName ?? '' }}
          onClose={close}
        />
      ) : null}
      {drawer?.mode === 'log' ? <LogInquiryDrawer onSave={log} onClose={close} /> : null}
    </AppPageLayout>
  );
}

function InquiryPanel({ inquiry, now, onClose, onSaved, onMakeContact, onMakeDeal, onReply }: {
  inquiry: CrmInquiry;
  now: Date;
  onClose: () => void;
  onSaved: (inquiry: CrmInquiry) => void;
  onMakeContact: () => void;
  onMakeDeal: () => void;
  onReply: () => void;
}) {
  const { saving, error, run } = useSave();
  const moves: Array<[InquiryStatus, string]> = inquiry.status === 'open' ? [['answered', 'Mark answered'], ['closed', 'Close']] : [['open', 'Reopen']];
  const rows: Array<[string, string]> = [
    ['From', senderLabel(inquiry)],
    ['Email', inquiry.fromEmail ?? '—'],
    ['Phone', inquiry.fromPhone ? formatPhone(inquiry.fromPhone) : '—'],
    ['Channel', CHANNEL_LABELS[inquiry.channel]],
    ['Item', inquiry.itemLabel ?? '—'],
    ['Received', `${formatDay(inquiry.receivedAt)} · ${waitingLabel(inquiry.receivedAt, now)} ago`],
    ['Status', STATUS_LABELS[inquiry.status]],
  ];
  const buttonClass = 'disabled:cursor-not-allowed disabled:opacity-45 inline-flex items-center justify-center whitespace-nowrap rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm font-semibold text-[var(--ink)] no-underline hover:border-[var(--accent)]';
  return (
    <CrmDrawer title={inquiry.subject ?? 'Question'} subtitle={`${CHANNEL_LABELS[inquiry.channel]} · ${senderLabel(inquiry)}`} onClose={onClose}>
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-5 py-5 sm:px-6">
        <section>
          <h4 data-own-color className="m-0 mb-2 text-[0.72rem] font-bold uppercase tracking-[0.16em] text-[var(--heading-ink)]">What they asked</h4>
          <p className="m-0 whitespace-pre-wrap rounded-xl border border-[var(--line)] bg-[var(--bg)] p-3 text-sm leading-relaxed text-[var(--ink)]">{inquiry.message || <span className="text-[var(--muted)]">No message.</span>}</p>
        </section>
        <dl className="m-0 grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-4 gap-y-2.5 text-sm">
          {rows.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-[var(--muted)]">{label}</dt>
              <dd className="m-0 text-[var(--ink)] [overflow-wrap:anywhere]">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      {error ? <p role="alert" className="m-0 px-5 pb-3 text-xs text-[var(--chip-danger-ink)] sm:px-6">{error}</p> : null}
      <div className="grid grid-cols-2 gap-2 border-t border-[var(--line)] px-5 py-4 sm:px-6">
        {inquiry.contactId ? null : <button type="button" onClick={onMakeContact} className={buttonClass}>Make contact</button>}
        {inquiry.dealId ? <Link to={dealPath(inquiry.dealId)} className={buttonClass}>Open deal</Link> : <button type="button" onClick={onMakeDeal} className={`${buttonClass} !border-transparent bg-[var(--accent)] !text-[var(--accent-ink)] hover:brightness-110`}>Make deal</button>}
        <button type="button" onClick={onReply} className={buttonClass}>Use a saved reply</button>
        {inquiry.fromEmail ? <a href={`mailto:${inquiry.fromEmail}?subject=${encodeURIComponent(`Re: ${inquiry.subject ?? 'your question'}`)}`} className={buttonClass}>Reply by email</a> : null}
        {inquiry.fromPhone ? <a href={`tel:${inquiry.fromPhone}`} className={buttonClass}>Call</a> : null}
        {moves.map(([status, label]) => (
          <button key={status} type="button" disabled={saving} onClick={() => void run(async () => onSaved(await crmAppApi.setCrmInquiryStatus(inquiry.id, status)))} className={buttonClass}>{label}</button>
        ))}
      </div>
    </CrmDrawer>
  );
}

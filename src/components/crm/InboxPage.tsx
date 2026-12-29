import { useCallback, useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { hasFullAccessRole } from '@/auth/roleAccess';
import { AppPageLayout } from '@/components/app/AppPageLayout';
import { WorkflowPageHeader } from '@/components/app/WorkflowPageHeader';
import { crmAppApi } from '@/services/app-api';
import type { UserRole } from '@/stores/auth/authTypes';
import { CrmDrawer } from './CrmDrawer';
import { ProfileDrawer } from './ContactProfileForm';
import { formatDay } from './contactDirectory';
import { formatPhone } from './contactProfile';
import { DealFormDrawer } from './DealForm';
import { dealPath } from './deals';
import {
  CHANNEL_LABELS, countByStatus, EMPTY_INQUIRY, filterInquiries, INQUIRY_CHANNELS, isLate, profileFromInquiry, senderLabel,
  STATUS_LABELS, validateInquiry, waitingLabel, type CrmInquiry, type InboxFilter, type InquiryChannel, type InquiryDraft, type InquiryErrors,
} from './inbox';
import { draftFromInquiry, newDealInput } from './pipeline';
import { ReplyPickerDrawer } from './SavedRepliesPage';
import { firstNameOf } from './savedReplies';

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

/** Signal Path CRM: open questions from every channel in one list. Read-only; nothing writes inquiries yet. */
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
              ? 'No open questions. New ones from eBay, Shopify, email, phone and the website land here.'
              : 'The questions table exists, but nothing feeds it yet. eBay, Shopify and the shared email inboxes need to be connected (Jarret, and Adam\'s OK for email). You can try logging a phone question now; saving is off.'}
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

      <p className="m-0 text-xs text-[var(--muted)]">Read-only preview: questions only show up here once eBay, Shopify and email are connected. Make deal saves. Make contact opens the form; saving it is off.</p>

      {drawer?.mode === 'view' ? (
        <InquiryPanel
          inquiry={drawer.inquiry}
          now={now}
          onClose={close}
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
      {drawer?.mode === 'log' ? <LogInquiryDrawer onClose={close} /> : null}
    </AppPageLayout>
  );
}

function InquiryPanel({ inquiry, now, onClose, onMakeContact, onMakeDeal, onReply }: {
  inquiry: CrmInquiry;
  now: Date;
  onClose: () => void;
  onMakeContact: () => void;
  onMakeDeal: () => void;
  onReply: () => void;
}) {
  const rows: Array<[string, string]> = [
    ['From', senderLabel(inquiry)],
    ['Email', inquiry.fromEmail ?? '—'],
    ['Phone', inquiry.fromPhone ? formatPhone(inquiry.fromPhone) : '—'],
    ['Channel', CHANNEL_LABELS[inquiry.channel]],
    ['Item', inquiry.itemLabel ?? '—'],
    ['Received', `${formatDay(inquiry.receivedAt)} · ${waitingLabel(inquiry.receivedAt, now)} ago`],
    ['Status', STATUS_LABELS[inquiry.status]],
  ];
  const buttonClass = 'inline-flex items-center justify-center whitespace-nowrap rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm font-semibold text-[var(--ink)] no-underline hover:border-[var(--accent)]';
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
      <div className="grid grid-cols-2 gap-2 border-t border-[var(--line)] px-5 py-4 sm:px-6">
        {inquiry.contactId ? null : <button type="button" onClick={onMakeContact} className={buttonClass}>Make contact</button>}
        {inquiry.dealId ? null : <button type="button" onClick={onMakeDeal} className={`${buttonClass} !border-transparent bg-[var(--accent)] !text-[var(--accent-ink)] hover:brightness-110`}>Make deal</button>}
        <button type="button" onClick={onReply} className={buttonClass}>Use a saved reply</button>
        {inquiry.fromEmail ? <a href={`mailto:${inquiry.fromEmail}?subject=${encodeURIComponent(`Re: ${inquiry.subject ?? 'your question'}`)}`} className={buttonClass}>Reply by email</a> : null}
        {inquiry.fromPhone ? <a href={`tel:${inquiry.fromPhone}`} className={buttonClass}>Call</a> : null}
      </div>
    </CrmDrawer>
  );
}

const fieldClass = 'w-full rounded-lg border bg-[var(--bg)] px-3 py-2 text-sm text-[var(--ink)] outline-none transition placeholder:text-[var(--muted)] focus:border-[var(--accent)]';

function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1.5 flex items-baseline justify-between gap-2 text-xs font-semibold text-[var(--ink)]">
        <span>{label}</span>
        {hint ? <span className="font-normal text-[var(--muted)]">{hint}</span> : null}
      </label>
      {children}
      {error ? <p className="m-0 mt-1 text-xs text-[var(--chip-danger-ink)]">{error}</p> : null}
    </div>
  );
}

/** A question taken by phone, in person or from somewhere not connected yet. Save is off. */
function LogInquiryDrawer({ onClose }: { onClose: () => void }) {
  const id = useId();
  const [draft, setDraft] = useState<InquiryDraft>(EMPTY_INQUIRY);
  const [touched, setTouched] = useState<Partial<Record<keyof InquiryErrors, boolean>>>({});
  const errors = useMemo(() => validateInquiry(draft), [draft]);
  const problems = Object.keys(errors).length;
  const set = <K extends keyof InquiryDraft>(key: K, value: InquiryDraft[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const touch = (key: keyof InquiryErrors) => setTouched((current) => ({ ...current, [key]: true }));
  const shown = (key: keyof InquiryErrors) => (touched[key] ? errors[key] : undefined);
  const border = (key: keyof InquiryErrors) => (shown(key) ? 'border-[var(--chip-danger-border)]' : 'border-[var(--line)]');

  return (
    <CrmDrawer title="Log a question" subtitle="Taken by phone, in person or somewhere not connected yet." onClose={onClose}>
      <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => event.preventDefault()} noValidate aria-label="Question">
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-5 sm:px-6">
          <Field id={`${id}-channel`} label="Came in by">
            <select id={`${id}-channel`} value={draft.channel} onChange={(event) => set('channel', event.target.value as InquiryChannel)} className={`${fieldClass} border-[var(--line)]`}>
              {INQUIRY_CHANNELS.map((key) => <option key={key} value={key}>{CHANNEL_LABELS[key]}</option>)}
            </select>
          </Field>
          <Field id={`${id}-name`} label="Their name" error={shown('from')}>
            <input id={`${id}-name`} value={draft.fromName} onChange={(event) => set('fromName', event.target.value)} onBlur={() => touch('from')} className={`${fieldClass} ${border('from')}`} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id={`${id}-email`} label="Email" hint="Optional" error={shown('fromEmail')}>
              <input id={`${id}-email`} type="email" value={draft.fromEmail} onChange={(event) => set('fromEmail', event.target.value)} onBlur={() => { touch('fromEmail'); touch('from'); }} className={`${fieldClass} ${border('fromEmail')}`} />
            </Field>
            <Field id={`${id}-phone`} label="Phone" hint="Optional" error={shown('fromPhone')}>
              <input id={`${id}-phone`} type="tel" value={draft.fromPhone} onChange={(event) => set('fromPhone', event.target.value)} onBlur={() => { touch('fromPhone'); touch('from'); set('fromPhone', formatPhone(draft.fromPhone)); }} className={`${fieldClass} ${border('fromPhone')}`} />
            </Field>
          </div>
          <Field id={`${id}-subject`} label="About" hint="Optional">
            <input id={`${id}-subject`} value={draft.subject} onChange={(event) => set('subject', event.target.value)} placeholder="e.g. Is the Marantz 2270 still available?" className={`${fieldClass} border-[var(--line)]`} />
          </Field>
          <Field id={`${id}-message`} label="What they asked" error={shown('message')}>
            <textarea id={`${id}-message`} rows={5} maxLength={2000} value={draft.message} onChange={(event) => set('message', event.target.value)} onBlur={() => touch('message')} className={`${fieldClass} resize-y leading-relaxed ${border('message')}`} />
          </Field>
        </div>
        <div className="border-t border-[var(--line)] px-5 py-4 sm:px-6">
          <p id={`${id}-save-note`} className="m-0 mb-3 flex items-center gap-2 text-xs text-[var(--muted)]">
            <span className={`inline-block h-2 w-2 shrink-0 rounded-full ${problems === 0 ? 'bg-[var(--chip-success-ink)]' : 'bg-[var(--chip-warning-ink)]'}`} aria-hidden="true" />
            <span>{problems === 0 ? 'Ready to save.' : `${problems} thing${problems === 1 ? '' : 's'} to finish.`} Saving is off in this preview. The database needs sender fields on inquiries first.</span>
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="inline-flex flex-1 items-center justify-center rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm font-semibold text-[var(--ink)] hover:border-[var(--accent)]">Cancel</button>
            <button type="submit" disabled aria-describedby={`${id}-save-note`} className="inline-flex flex-1 cursor-not-allowed items-center justify-center rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-ink)] opacity-45">Save question</button>
          </div>
        </div>
      </form>
    </CrmDrawer>
  );
}

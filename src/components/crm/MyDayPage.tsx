import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { hasFullAccessRole } from '@/auth/roleAccess';
import { AppPageLayout } from '@/components/app/AppPageLayout';
import { WorkflowPageHeader } from '@/components/app/WorkflowPageHeader';
import { getTodayGreeting } from '@/components/dashboard/todayGreeting';
import { crmAppApi } from '@/services/app-api';
import type { BuyerRow, CrmDueFollowUp, CrmInquiry, CrmPickup, CrmTradeIn } from '@/services/app-api/crm';
import { useAuthStore } from '@/stores/auth/authStore';
import type { UserRole } from '@/stores/auth/authTypes';
import { followUpPath } from './followUpDraft';
import { bucketFollowUps, CRM_FOLLOW_UPS_PATH, dueLabel, followUpWho, fromDue } from './followUpList';
import { CRM_INBOX_PATH, isLate, senderLabel, waitingLabel } from './inbox';
import { CRM_DEALS_PATH, dealPath, isDealDue } from './deals';
import { leadViewPath } from './leads';
import { buildNudges } from './nudges';
import { forWhom, type WhoseWork } from './owners';
import { FilterChips } from './pageParts';
import { daysInStage, formatCents, STAGE_LABELS } from './pipeline';
import { CRM_PICKUPS_PATH, pickupsOn, todayIso } from './pickups';
import { CRM_REVIEWS_PATH, REVIEW_WINDOW, reviewCandidates } from './reviewRequests';
import { loadDeals, type DealsData } from './useDeals';
import { useQuietLeads } from './useQuietLeads';
import { CRM_TRADE_INS_PATH, TRADE_IN_STAGE_LABELS, tradeInRows } from './tradeIns';

export const CRM_MY_DAY_PATH = '/crm/today';

type Load<T> = { status: 'loading' } | { status: 'ready'; value: T } | { status: 'off' } | { status: 'error' };

/** Signal Path CRM: what needs doing today, in one place, for you or for everyone (#80). Pickups and review requests have no owner, so everyone sees them. */
export function MyDayPage({ currentUserRole, currentUserName }: { currentUserRole: UserRole; currentUserName?: string }) {
  const fullAccess = hasFullAccessRole(currentUserRole);
  const navigate = useNavigate();
  const now = useMemo(() => new Date(), []);
  const quiet = useQuietLeads(fullAccess);
  const me = useAuthStore((state) => state.users.find((user) => user.id === state.currentUserId) ?? null);
  const [whose, setWhose] = useState<WhoseWork>('mine');
  const [followUps, setFollowUps] = useState<Load<CrmDueFollowUp[]>>({ status: 'loading' });
  const [inquiries, setInquiries] = useState<Load<CrmInquiry[]>>({ status: 'loading' });
  const [deals, setDeals] = useState<Load<DealsData>>({ status: 'loading' });
  const [buyers, setBuyers] = useState<Load<BuyerRow[]>>({ status: 'loading' });
  const [pickups, setPickups] = useState<Load<CrmPickup[]>>({ status: 'loading' });
  const [tradeIns, setTradeIns] = useState<Load<CrmTradeIn[]>>({ status: 'loading' });

  useEffect(() => {
    if (!fullAccess) return;
    let cancelled = false;
    const guard = <T,>(set: (value: Load<T>) => void) => (value: Load<T>) => { if (!cancelled) set(value); };
    crmAppApi.getCrmDueFollowUps().then((value) => guard(setFollowUps)({ status: 'ready', value })).catch(() => guard(setFollowUps)({ status: 'error' }));
    crmAppApi.listCrmInquiries().then((r) => guard(setInquiries)(r.ready ? { status: 'ready', value: r.inquiries } : { status: 'off' })).catch(() => guard(setInquiries)({ status: 'error' }));
    loadDeals().then((r) => guard(setDeals)(r.ready ? { status: 'ready', value: r } : { status: 'off' })).catch(() => guard(setDeals)({ status: 'error' }));
    const from = new Date(now.getTime() - (REVIEW_WINDOW.maxDays + 1) * 86_400_000).toISOString().slice(0, 10);
    crmAppApi.getBuyers({ from }).then((r) => guard(setBuyers)({ status: 'ready', value: r.buyers })).catch(() => guard(setBuyers)({ status: 'error' }));
    crmAppApi.listCrmPickups().then((r) => guard(setPickups)(r.ready ? { status: 'ready', value: r.rows } : { status: 'off' })).catch(() => guard(setPickups)({ status: 'error' }));
    crmAppApi.listCrmTradeIns().then((r) => guard(setTradeIns)(r.ready ? { status: 'ready', value: r.rows } : { status: 'off' })).catch(() => guard(setTradeIns)({ status: 'error' }));
    return () => { cancelled = true; };
  }, [fullAccess, now]);

  const due = useMemo(() => (followUps.status === 'ready' ? bucketFollowUps(fromDue(followUps.value), now) : null), [followUps, now]);
  const mineOnly = whose === 'mine' && me !== null;
  const myFollowUps = forWhom(due ? [...due.overdue, ...due.today] : [], whose, me);
  const openQuestions = useMemo(() => (inquiries.status === 'ready' ? inquiries.value.filter((q) => q.status === 'open').sort((a, b) => a.receivedAt.localeCompare(b.receivedAt)) : []), [inquiries]);
  const dueDeals = useMemo(() => (deals.status === 'ready' ? deals.value.deals.filter((d) => isDealDue(d, now, deals.value.days)).sort((a, b) => daysInStage(b, now) - daysInStage(a, now)) : []), [deals, now]);
  const reviews = useMemo(() => (buyers.status === 'ready' ? reviewCandidates(buyers.value, now) : []), [buyers, now]);
  const pickupsToday = useMemo(() => (pickups.status === 'ready' ? pickupsOn(pickups.value, todayIso(now)).sort((a, b) => (a.window ?? '\uffff').localeCompare(b.window ?? '\uffff')) : []), [pickups, now]);
  const lateTradeIns = useMemo(() => (tradeIns.status === 'ready' ? tradeInRows(tradeIns.value, now).filter((row) => row.late).sort((a, b) => b.days - a.days) : []), [tradeIns, now]);

  // Without the deals the list would look complete when it isn't, so it waits for both.
  const nudgeLoad = quiet.status !== 'ready' ? quiet.status : deals.status === 'off' ? 'ready' : deals.status;
  const nudges = useMemo(() => (quiet.status === 'ready' && nudgeLoad === 'ready' ? buildNudges(quiet.value, deals.status === 'ready' ? deals.value : null, now) : []), [quiet, deals, nudgeLoad, now]);

  const myNudges = forWhom(nudges, whose, me);
  const myQuestions = forWhom(openQuestions, whose, me);
  const myDeals = forWhom(dueDeals, whose, me);
  const myTradeIns = forWhom(lateTradeIns, whose, me);

  if (!fullAccess) {
    return (
      <AppPageLayout>
        <WorkflowPageHeader eyebrow="CRM" title="My day" />
        <p className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-5 py-10 text-center text-sm text-[var(--muted)]">My day is limited to admin, owner and developer accounts.</p>
      </AppPageLayout>
    );
  }

  const total = myFollowUps.rows.length + myQuestions.rows.length + myDeals.rows.length + myNudges.rows.length + reviews.length + pickupsToday.length + myTradeIns.rows.length;
  const dateLine = now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  const seeAll = () => setWhose('everyone');
  const allLoaded = [followUps, inquiries, deals, quiet, buyers, pickups, tradeIns].every((load) => load.status !== 'loading');

  return (
    <AppPageLayout>
      <WorkflowPageHeader
        eyebrow="My day"
        title={getTodayGreeting(currentUserName, now)}
        detail={`${dateLine}${allLoaded ? ` · ${total === 0 ? 'nothing waiting' : `${total} thing${total === 1 ? '' : 's'} to do`}` : ''}`}
        actions={me ? <FilterChips label="Whose work" value={whose} onChange={setWhose} options={[{ value: 'mine', label: 'Mine' }, { value: 'everyone', label: 'Everyone' }]} /> : undefined}
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Follow-ups due" count={myFollowUps.rows.length} unowned={myFollowUps.unowned} onSeeAll={seeAll} load={followUps.status} action={{ label: 'All follow-ups', onClick: () => navigate(CRM_FOLLOW_UPS_PATH) }} empty={mineOnly ? 'None of yours are due today.' : 'Nothing due today.'}>
          {myFollowUps.rows.slice(0, 6).map((row) => (
            <Row key={row.id} onClick={() => navigate(followUpPath(row))} title={followUpWho(row)} sub={row.note ?? 'No note'} right={dueLabel(row.dueAt, now)} warn={due?.overdue.includes(row)} />
          ))}
        </Card>

        <Card title="Questions waiting" count={myQuestions.rows.length} unowned={myQuestions.unowned} onSeeAll={seeAll} load={inquiries.status} action={{ label: 'Inbox', onClick: () => navigate(CRM_INBOX_PATH) }} empty={mineOnly ? 'No open questions of yours.' : 'No open questions.'} off="Not connected yet: questions show up once eBay, Shopify and email feed the Inbox.">
          {myQuestions.rows.slice(0, 6).map((q) => (
            <Row key={q.id} onClick={() => navigate(CRM_INBOX_PATH)} title={senderLabel(q)} sub={q.subject ?? q.message ?? 'No subject'} right={waitingLabel(q.receivedAt, now)} warn={isLate(q, now)} />
          ))}
        </Card>

        <Card title="Deals to follow up" count={myDeals.rows.length} unowned={myDeals.unowned} onSeeAll={seeAll} load={deals.status} action={{ label: 'Deals', onClick: () => navigate(CRM_DEALS_PATH) }} empty={mineOnly ? 'None of your deals are waiting on a follow-up.' : 'No deals waiting on a follow-up.'} off="Not set up yet: deals need a table.">
          {myDeals.rows.slice(0, 6).map((d) => (
            <Row key={d.id} onClick={() => navigate(dealPath(d.id))} title={d.title} sub={`${STAGE_LABELS[d.stage]}${d.nextStep ? ` · Next: ${d.nextStep}` : ''}`} right={`${daysInStage(d, now)} days${d.valueCents ? ` · ${formatCents(d.valueCents)}` : ''}`} warn />
          ))}
        </Card>

        <Card title="No contact in 2 weeks" count={myNudges.rows.length} unowned={myNudges.unowned} onSeeAll={seeAll} load={nudgeLoad} action={{ label: 'Going cold', onClick: () => navigate(leadViewPath('cold')) }} empty={mineOnly ? 'None of yours just reached 14 days without contact.' : 'Nothing just reached 14 days without contact.'}>
          {myNudges.rows.slice(0, 6).map((n) => (
            <Row key={n.path} onClick={() => navigate(n.path)} title={n.title} sub={n.sub} right={`${n.days} days`} warn />
          ))}
        </Card>

        <Card title="Pickups today" count={pickupsToday.length} load={pickups.status} action={{ label: 'Pickups', onClick: () => navigate(CRM_PICKUPS_PATH) }} empty="No pickups today." off="Not set up yet: pickups need a table.">
          {pickupsToday.slice(0, 6).map((p) => (
            <Row key={p.id} onClick={() => navigate(CRM_PICKUPS_PATH)} title={p.contactName ?? 'Unknown seller'} sub={`${p.items} · ${p.address}`} right={p.window ?? 'Any time'} />
          ))}
        </Card>

        <Card title="Trade-ins waiting too long" count={myTradeIns.rows.length} unowned={myTradeIns.unowned} onSeeAll={seeAll} load={tradeIns.status} action={{ label: 'Trade-ins', onClick: () => navigate(CRM_TRADE_INS_PATH) }} empty={mineOnly ? 'None of your trade-ins are waiting.' : 'No trade-ins waiting.'} off="Not set up yet: trade-ins need a table.">
          {myTradeIns.rows.slice(0, 6).map((t) => (
            <Row key={t.id} onClick={() => navigate(CRM_TRADE_INS_PATH)} title={t.tradingIn} sub={`${TRADE_IN_STAGE_LABELS[t.stage]}${t.contactName ? ` · ${t.contactName}` : ''}`} right={`${t.days} days`} warn />
          ))}
        </Card>

        <Card title="Ask for a review" count={reviews.length} load={buyers.status} action={{ label: 'Review requests', onClick: () => navigate(CRM_REVIEWS_PATH) }} empty="No recent buyers to ask.">
          {reviews.slice(0, 6).map((c) => (
            <Row key={c.key} onClick={() => navigate(CRM_REVIEWS_PATH)} title={c.name ?? c.email} sub={c.item ?? 'Item not named'} right={`${c.daysAgo} days ago`} />
          ))}
        </Card>
      </div>

      <p className="m-0 text-xs text-[var(--muted)]">{mineOnly ? 'Mine shows the follow-ups, questions, leads, deals and trade-ins you own. Pickups and review requests have no owner, so everyone sees them.' : "Showing everyone's work."}{quiet.status === 'ready' && !quiet.value.mailbox ? ' Emails don’t count as contact until a mailbox is connected.' : ''}</p>
    </AppPageLayout>
  );
}

function Card({ title, count, unowned = 0, onSeeAll, load, action, empty, off, children }: {
  title: string;
  count: number;
  /** Left out of Mine because nobody owns them. */
  unowned?: number;
  onSeeAll?: () => void;
  load: Load<unknown>['status'];
  action: { label: string; onClick: () => void };
  empty: string;
  off?: string;
  children: ReactNode;
}) {
  return (
    <section className="flex min-w-0 flex-col rounded-2xl border border-[var(--line)] bg-[var(--panel)]">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] px-4 py-3">
        <h3 data-own-color className="m-0 flex items-center gap-2 text-[0.75rem] font-bold uppercase tracking-[0.14em] text-[var(--heading-ink)]">
          {title}
          {load === 'ready' ? <span className={`rounded-full px-1.5 text-[0.7rem] tracking-normal ${count ? 'bg-[var(--accent-soft-bg)] text-[var(--accent)]' : 'text-[var(--muted)]'}`}>{count}</span> : null}
        </h3>
        <button type="button" onClick={action.onClick} className="text-xs font-semibold text-[var(--accent)] hover:underline">{action.label} →</button>
      </div>
      {load === 'loading' ? <p className="m-0 px-4 py-6 text-center text-sm text-[var(--muted)]">Loading…</p>
        : load === 'error' ? <p className="m-0 px-4 py-6 text-center text-sm text-[var(--muted)]">Couldn't load. Try again in a moment.</p>
          : load === 'off' ? <p className="m-0 px-4 py-6 text-center text-sm text-[var(--muted)]">{off}</p>
            : count === 0 ? <p className="m-0 px-4 py-6 text-center text-sm text-[var(--muted)]">{empty}</p>
              : <ul className="m-0 list-none divide-y divide-[var(--line)] p-0">{children}</ul>}
      {load === 'ready' && unowned > 0 ? (
        <button type="button" onClick={onSeeAll} className="border-0 border-t border-solid border-[var(--line)] px-4 py-2 text-left text-xs font-semibold text-[var(--chip-warning-ink)] hover:underline">
          {unowned} with no owner. See everyone's →
        </button>
      ) : null}
    </section>
  );
}

function Row({ title, sub, right, warn, onClick }: { title: string; sub: string; right: string; warn?: boolean; onClick: () => void }) {
  return (
    <li>
      <button type="button" onClick={onClick} className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition hover:bg-[var(--panel-soft)]">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-[var(--ink)]">{title}</span>
          <span className="block truncate text-xs text-[var(--muted)]">{sub}</span>
        </span>
        <span className={`shrink-0 text-xs ${warn ? 'font-semibold text-[var(--chip-warning-ink)]' : 'text-[var(--muted)]'}`}>{right}</span>
      </button>
    </li>
  );
}

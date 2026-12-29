import { useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { hasFullAccessRole } from '@/auth/roleAccess';
import { AppPageLayout } from '@/components/app/AppPageLayout';
import { WorkflowPageHeader } from '@/components/app/WorkflowPageHeader';
import { crmAppApi } from '@/services/app-api';
import type { UserRole } from '@/stores/auth/authTypes';
import { DealFormDrawer } from './DealForm';
import { DealBoard, DealList } from './dealParts';
import { buildBoard, DEAL_VIEWS, dealPath, dealsInView, dealViewFrom, dealViewPath, searchDeals, summarizeDeals, type DealView } from './deals';
import { FilterChips, LoadError, NotReadyNote, PanelMessage, PrimaryButton, SearchBox, Toolbar } from './pageParts';
import { DEAL_TRACK_LABELS, DEAL_TRACKS, emptyDeal, formatCents, newDealInput, type CrmDeal, type DealTrack } from './pipeline';
import { useDeals } from './useDeals';
import { useEmail } from './useEmail';
import { buildThreadLookup, waitingNote } from './waiting';

const EMPTY_VIEW: Record<DealView, string> = {
  board: 'No open deals.',
  reply: 'No one is waiting on a reply.',
  due: 'No deals are waiting on a follow-up.',
  cold: 'No open deal has gone quiet.',
  closed: 'No closed deals yet.',
};

/** Signal Path CRM: deals as a board of stages, plus the ones to follow up and the closed ones. */
export function DealsPage({ currentUserRole }: { currentUserRole: UserRole }) {
  const fullAccess = hasFullAccessRole(currentUserRole);
  const location = useLocation();
  const navigate = useNavigate();
  const view = dealViewFrom(location.search);
  const [attempt, setAttempt] = useState(0);
  const [track, setTrack] = useState<DealTrack>('buy');
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const now = useMemo(() => new Date(), []);
  const { data, failed } = useDeals(fullAccess, attempt);

  const email = useEmail(fullAccess, attempt);
  const threadsFor = useMemo(() => buildThreadLookup(email.data?.ready ? email.data.threads : []), [email.data]);
  const note = email.failed || email.data ? waitingNote(view, email.failed ? 'failed' : email.data?.ready ? 'ready' : 'off') : null;

  const deals = useMemo(() => data?.deals ?? [], [data]);
  const days = useMemo(() => data?.days ?? {}, [data]);
  const inView = useMemo(() => dealsInView(deals, track, view, now, days, threadsFor), [deals, track, view, now, days, threadsFor]);
  const shown = useMemo(() => searchDeals(inView, search), [inView, search]);
  const board = useMemo(() => buildBoard(shown, track, now, days), [shown, track, now, days]);
  const summary = summarizeDeals(inView);
  // With no mailbox there is no telling who is waiting, so that view shows no number instead of a 0.
  const counted = view !== 'reply' || Boolean(email.data?.ready);
  const open = (deal: CrmDeal) => navigate(dealPath(deal.id));

  if (!fullAccess) {
    return (
      <AppPageLayout>
        <WorkflowPageHeader eyebrow="CRM" title="Deals" />
        <PanelMessage>Deals are limited to admin, owner and developer accounts.</PanelMessage>
      </AppPageLayout>
    );
  }

  return (
    <AppPageLayout>
      <WorkflowPageHeader
        eyebrow={view === 'board' ? 'CRM' : 'CRM · Deals'}
        title={view === 'board' ? 'Deals' : DEAL_VIEWS.find((option) => option.value === view)?.label ?? 'Deals'}
        detail={data?.ready && counted ? `${summary.count} ${summary.count === 1 ? 'deal' : 'deals'} · ${formatCents(summary.valueCents)}` : undefined}
        actions={<PrimaryButton onClick={() => setAdding(true)}>+ New deal</PrimaryButton>}
      />

      {failed ? (
        <LoadError message="Deals could not load. The database may be busy; try again in a moment." onRetry={() => setAttempt((value) => value + 1)} />
      ) : !data ? (
        <PanelMessage>Loading deals…</PanelMessage>
      ) : (
        <>
          {!data.ready ? <NotReadyNote>Not set up yet: deals need a table in the database. Nothing saves until then.</NotReadyNote> : null}
          <Toolbar>
            <FilterChips label="Deal type" options={DEAL_TRACKS.map((value) => ({ value, label: DEAL_TRACK_LABELS[value], count: counted ? dealsInView(deals, value, view, now, days, threadsFor).length : undefined }))} value={track} onChange={setTrack} />
            <SearchBox label="Search deals" value={search} onChange={setSearch} placeholder="Search by gear, person or next step" />
            {/* On a computer the views are in the CRM menu. */}
            <div className="md:hidden">
              <FilterChips label="Deal view" options={DEAL_VIEWS} value={view} onChange={(value) => navigate(dealViewPath(value))} />
            </div>
          </Toolbar>

          {note && shown.length ? <p className="m-0 text-sm text-[var(--muted)]">{note}</p> : null}
          {view === 'board' ? <DealBoard columns={board} now={now} days={days} onOpen={open} /> : shown.length ? <DealList deals={shown} now={now} days={days} onOpen={open} /> : null}
          {shown.length === 0 && (data.ready || view !== 'board') ? (
            <PanelMessage>{search.trim() ? 'No deals match that search.' : view === 'reply' && note ? note : EMPTY_VIEW[view]}</PanelMessage>
          ) : null}
        </>
      )}

      {adding ? <DealFormDrawer title="New deal" subtitle="Something being bought in or sold." initial={emptyDeal(track)} onSave={async (draft) => navigate(dealPath((await crmAppApi.addCrmDeal(newDealInput(draft))).id))} onClose={() => setAdding(false)} /> : null}
    </AppPageLayout>
  );
}

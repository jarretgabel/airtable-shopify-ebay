import { useCallback, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { hasFullAccessRole } from '@/auth/roleAccess';
import { AppPageLayout } from '@/components/app/AppPageLayout';
import { WorkflowPageHeader } from '@/components/app/WorkflowPageHeader';
import { crmAppApi } from '@/services/app-api';
import type { UserRole } from '@/stores/auth/authTypes';
import { DeclineDrawer } from './DeclineDrawer';
import { LeadFormDrawer } from './LeadForm';
import { RatingChip } from './leadParts';
import { countLeads, gearSummary, LEAD_VIEWS, leadAge, leadName, leadPath, leadsInView, leadViewFrom, leadViewPath, leadWaitDate, searchLeads, unqualifiedReason, type CrmLead, type LeadView } from './leads';
import { LeadValue } from './LeadValue';
import { byValue, LEAD_SORTS, type LeadSort } from './leadValues';
import { LEAD_STATUS_LABELS, leadStatus, statusOptions, withStatus, type LeadStatusFilter } from './leadStatus';
import { FilterChips, LoadError, PanelMessage, PrimaryButton, SearchBox, Toolbar } from './pageParts';
import { TriageAnswer } from './TriageAnswer';
import { useLeads } from './useLeads';
import { buildThreadLookup, waitingNote } from './waiting';

const PAGE_SIZE = 50;

const EMPTY_VIEW: Record<LeadView, string> = {
  open: 'No open leads. New quote requests land here.',
  new: 'Nothing new in the last 7 days.',
  reply: 'No one is waiting on a reply.',
  due: 'No open lead has a follow-up due.',
  cold: 'No open lead has gone quiet.',
  junk: 'Nothing looks like junk right now. New quote requests are checked every hour.',
  deal: 'No lead has been made into a deal yet.',
  unqualified: 'No unqualified leads.',
};

const JUNK_NOTE = 'An AI check thinks these aren’t worth a reply. It makes mistakes, and nothing has been declined or hidden: they are all still under All open. Your answers show how far to trust it.';

const VALUE_NOTE = 'Value is an AI guess at what the gear would sell for: green from $2,000, yellow from $1,000, red below that. Use it to pick what to look at first, not to set an offer.';

const GRID = 'md:grid md:grid-cols-[minmax(0,1.1fr)_minmax(0,1.7fr)_7.5rem_7rem] md:items-center md:gap-4';

function LeadRow({ lead, statusLabel, since, now, onOpen }: { lead: CrmLead; statusLabel: string | null; since: string; now: Date; onOpen: () => void }) {
  const detail = lead.open ? lead.gear.map((item) => item.issues).find(Boolean) : unqualifiedReason(lead);
  return (
    <button type="button" onClick={onOpen} aria-label={`Open lead from ${leadName(lead)}`} className={`relative flex w-full flex-col gap-1 px-4 py-3.5 text-left transition hover:bg-[var(--accent-soft-bg)] sm:px-5 xl:min-w-0 xl:flex-1 ${GRID}`}>
      <span className="min-w-0 pr-20 md:pr-0">
        <span className="block truncate text-sm font-semibold text-[var(--ink)]">{leadName(lead)}</span>
        <span className="block truncate text-xs text-[var(--muted)]">{[statusLabel, lead.location ?? lead.zip ?? lead.source].filter(Boolean).join(' · ')}</span>
      </span>
      <span className="min-w-0">
        <span className="block truncate text-sm text-[var(--ink)]">{gearSummary(lead)}</span>
        {detail ? <span className="block truncate text-xs text-[var(--muted)]">{detail}</span> : null}
      </span>
      <span className="min-w-0"><RatingChip item={lead.gear[0]} /></span>
      <span className="absolute right-4 top-3.5 text-xs text-[var(--muted)] sm:right-5 md:static md:text-right">{leadAge(since, now)}</span>
    </button>
  );
}

/** Signal Path CRM: every quote request that needs an answer, one row per seller. */
export function LeadsPage({ currentUserRole, currentUserName }: { currentUserRole: UserRole; currentUserName?: string }) {
  const fullAccess = hasFullAccessRole(currentUserRole);
  const location = useLocation();
  const navigate = useNavigate();
  const view = leadViewFrom(location.search);
  const [attempt, setAttempt] = useState(0);
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [adding, setAdding] = useState(false);
  const [declining, setDeclining] = useState<CrmLead | null>(null);
  const [status, setStatus] = useState<LeadStatusFilter>('all');
  const [sort, setSort] = useState<LeadSort>('default');
  const now = useMemo(() => new Date(), []);
  const closeAdd = useCallback(() => setAdding(false), []);
  const closeDecline = useCallback(() => setDeclining(null), []);
  const { data, failed, showSaved, showTriage, showValue } = useLeads(fullAccess, attempt);

  const signals = useMemo(() => ({ states: data?.states ?? null, threadsFor: buildThreadLookup(data?.threads ?? []), triage: data?.triage ?? null }), [data]);
  const counts = useMemo(() => (data ? countLeads(data.leads, data.due, now, signals) : null), [data, now, signals]);
  const inView = useMemo(() => (data ? leadsInView(data.leads, view, data.due, now, signals) : []), [data, view, now, signals]);
  const noCheck = data !== null && data.triage === null;
  const note = !data ? null : view === 'junk' ? (noCheck ? 'The junk check could not load. Reload the page to try again.' : JUNK_NOTE) : waitingNote(view, data.email);
  // With no mailbox there is no telling who is waiting, so that view shows no number instead of a 0.
  const countOf = (value: LeadView) => ((value === 'reply' && data?.email !== 'ready') || (value === 'junk' && noCheck) ? undefined : counts?.[value]);
  const total = countOf(view);
  const states = data?.states ?? null;
  // These views are a single status already, and there is nothing left to pick between by value.
  const decided = view === 'unqualified' || view === 'deal';
  const statuses = states && !decided ? statusOptions(inView, states) : null;
  const values = decided ? null : data?.values ?? null;
  const matching = searchLeads(statuses?.some((option) => option.value === status) ? withStatus(inView, status, states) : inView, search);
  const shown = values && sort === 'value' ? byValue(matching, values) : matching;
  const title = view === 'open' ? 'Leads' : LEAD_VIEWS.find((option) => option.value === view)?.label ?? 'Leads';

  if (!fullAccess) {
    return (
      <AppPageLayout>
        <WorkflowPageHeader eyebrow="CRM" title="Leads" />
        <PanelMessage>Leads are limited to admin, owner and developer accounts.</PanelMessage>
      </AppPageLayout>
    );
  }

  return (
    <AppPageLayout>
      <WorkflowPageHeader eyebrow={view === 'open' ? 'CRM' : 'CRM · Leads'} title={title} detail={total === undefined ? undefined : `${total} ${total === 1 ? 'lead' : 'leads'}`} actions={<PrimaryButton onClick={() => setAdding(true)}>+ Add a lead</PrimaryButton>} />

      {failed ? (
        <LoadError message="Leads could not load. The database may be busy; try again in a moment." onRetry={() => setAttempt((value) => value + 1)} />
      ) : !data || !counts ? (
        <PanelMessage>Loading leads…</PanelMessage>
      ) : (
        <>
          <Toolbar>
            <SearchBox label="Search leads" value={search} onChange={(value) => { setSearch(value); setLimit(PAGE_SIZE); }} placeholder="Search by name, gear, email, phone or place" />
            {/* On a computer the views are in the CRM menu. */}
            <div className="md:hidden">
              <FilterChips label="Lead view" options={LEAD_VIEWS.map((option) => ({ ...option, count: countOf(option.value) }))} value={view} onChange={(value) => { setLimit(PAGE_SIZE); navigate(leadViewPath(value)); }} />
            </div>
            {statuses ? <FilterChips label="Status" options={statuses} value={status} onChange={(value) => { setLimit(PAGE_SIZE); setStatus(value); }} /> : null}
            {values?.size ? <FilterChips label="Sort" options={LEAD_SORTS} value={sort} onChange={(value) => { setLimit(PAGE_SIZE); setSort(value); }} /> : null}
          </Toolbar>

          {states ? null : <p role="status" className="m-0 text-sm text-[var(--chip-warning-ink)]">Saved statuses and leads added by hand could not load. Reload the page to try again.</p>}
          {data.values ? null : <p role="status" className="m-0 text-sm text-[var(--muted)]">Value estimates could not load. Reload the page to try again.</p>}
          {values?.size && shown.length ? <p className="m-0 text-sm text-[var(--muted)]">{VALUE_NOTE}</p> : null}
          {note && shown.length ? <p className="m-0 text-sm text-[var(--muted)]">{note}</p> : null}
          {shown.length === 0 ? (
            <PanelMessage>{search.trim() ? 'No leads match that search.' : (view === 'reply' || (view === 'junk' && noCheck)) && note ? note : EMPTY_VIEW[view]}</PanelMessage>
          ) : (
            <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--panel)]">
              <div aria-hidden="true" className="hidden border-b border-[var(--line)] text-[0.7rem] font-bold uppercase tracking-[0.14em] text-[var(--muted)] md:flex">
                <div className={`min-w-0 flex-1 px-5 py-2.5 ${GRID}`}>
                  <span>Seller</span><span>Gear</span><span>Condition</span><span className="text-right">{view === 'cold' ? 'Last contact' : 'Waiting'}</span>
                </div>
                {values?.size ? <span className="hidden w-52 shrink-0 py-2.5 xl:block">Value</span> : null}
              </div>
              <ul className="m-0 list-none divide-y divide-[var(--line)] p-0">
                {shown.slice(0, limit).map((lead) => (
                  <li key={`${lead.open ? 'open' : 'closed'}-${lead.id}`} className="xl:flex xl:flex-wrap xl:items-center">
                    <LeadRow lead={lead} statusLabel={states ? LEAD_STATUS_LABELS[leadStatus(lead, states)] : null} since={leadWaitDate(lead, view, signals)} now={now} onOpen={() => navigate(leadPath(lead.id))} />
                    {values?.size ? <LeadValue lead={lead} value={values.get(lead.id)} onAnswer={async (feedback) => showValue(await crmAppApi.saveCrmValueFeedback(lead.id, feedback))} /> : null}
                    {view === 'junk' && data.triage?.get(lead.id) ? <TriageAnswer lead={lead} triage={data.triage.get(lead.id)!} onAnswer={async (feedback) => showTriage(await crmAppApi.saveCrmTriageFeedback(lead.id, feedback))} onDecline={() => setDeclining(lead)} /> : null}
                  </li>
                ))}
              </ul>
              {shown.length > limit ? (
                <button type="button" onClick={() => setLimit((value) => value + PAGE_SIZE)} className="w-full border-t border-[var(--line)] px-5 py-3 text-sm font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft-bg)]">
                  Show more ({shown.length - limit} left)
                </button>
              ) : null}
            </div>
          )}
        </>
      )}
      {declining ? <DeclineDrawer lead={declining} triage={data?.triage?.get(declining.id)} value={data?.values?.get(declining.id)} currentUserName={currentUserName} onDeclined={async (reason) => { showSaved(await crmAppApi.updateCrmLead(declining.id, { status: 'unqualified', reason })); setDeclining(null); }} onClose={closeDecline} /> : null}
      {adding ? <LeadFormDrawer leads={data?.leads ?? []} onSave={async (input) => { const saved = await crmAppApi.addCrmLead(input); navigate(leadPath(saved.id ?? '')); }} onOpenLead={(id) => navigate(leadPath(id))} onClose={closeAdd} /> : null}
    </AppPageLayout>
  );
}

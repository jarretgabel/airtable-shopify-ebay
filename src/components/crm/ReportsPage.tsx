import { useEffect, useMemo, useState } from 'react';
import { hasFullAccessRole } from '@/auth/roleAccess';
import { AppPageLayout } from '@/components/app/AppPageLayout';
import { WorkflowPageHeader } from '@/components/app/WorkflowPageHeader';
import { DashboardSellersSection } from '@/components/dashboard/DashboardSellersSection';
import { crmAppApi } from '@/services/app-api';
import type { CrmStatusEvent } from '@/services/app-api/crm';
import type { UserRole } from '@/stores/auth/authTypes';
import { summarizeDeals } from './deals';
import { unqualifiedReason, type CrmLead } from './leads';
import { FilterChips, LoadError, NotSetUp, PanelMessage, Toolbar } from './pageParts';
import { CLOSED_STAGES, DEAL_TRACK_LABELS, DEAL_TRACKS, formatCents, type CrmDeal, type DealTrack } from './pipeline';
import { BarReport, StatTile } from './reportParts';
import { averageStageDays, closedDeals, leadAges, REPORT_PERIODS, stageCounts, summarizeClosed, tally, type ReportPeriod } from './reports';
import { useDeals } from './useDeals';
import { useLeads } from './useLeads';

type Report = 'leads' | 'deals' | 'sellers';
const REPORTS: Array<{ value: Report; label: string }> = [{ value: 'leads', label: 'Leads' }, { value: 'deals', label: 'Deals' }, { value: 'sellers', label: 'Sellers' }];
const MONTH_DAYS = 30;
const count = (value: number): string => value.toLocaleString('en-US');

function LeadReport({ leads, now }: { leads: CrmLead[]; now: Date }) {
  const open = leads.filter((lead) => lead.open && !lead.dealId);
  const closed = leads.filter((lead) => !lead.open);
  const within = (days: number) => open.filter((lead) => now.getTime() - Date.parse(lead.submittedAt) < days * 86_400_000).length;
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Open leads" value={count(open.length)} />
        <StatTile label="New this week" value={count(within(7))} />
        <StatTile label="Waiting over a month" value={count(open.length - within(MONTH_DAYS))} />
        <StatTile label="Unqualified" value={count(closed.length)} />
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-2">
        <BarReport title="How long open leads have waited" rows={leadAges(leads, now)} unit="leads" empty="No open leads." />
        <BarReport title="How sellers heard of us" rows={tally(open.map((lead) => lead.heard))} unit="open leads" empty="No open leads." note="From the question on the quote form, for open leads." />
        <BarReport title="Why leads were unqualified" rows={tally(closed.map(unqualifiedReason))} unit="leads" empty="No unqualified leads." />
      </div>
      <p className="m-0 text-xs text-[var(--muted)]">Accepted requests move to the Parking Lot, and leads that became deals are on the Deals report. Neither is counted here.</p>
    </>
  );
}

function DealReport({ deals, events, track, period, now }: { deals: CrmDeal[]; events: CrmStatusEvent[] | null; track: DealTrack; period: ReportPeriod; now: Date }) {
  const open = summarizeDeals(deals.filter((deal) => deal.track === track && !CLOSED_STAGES.has(deal.stage)));
  const closed = closedDeals(deals, track, period, now);
  const summary = summarizeClosed(closed);
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Open deals now" value={count(open.count)} note={formatCents(open.valueCents)} />
        <StatTile label="Won" value={count(summary.won)} note={formatCents(summary.wonCents)} />
        <StatTile label="Lost" value={count(summary.lost)} note={summary.unqualified ? `plus ${count(summary.unqualified)} unqualified` : undefined} />
        <StatTile label="Win rate" value={summary.winRate === null ? '—' : `${summary.winRate}%`} note="Won out of won and lost" />
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-2">
        <BarReport title="Open deals by stage" rows={stageCounts(deals, track)} unit="deals" empty="No open deals." />
        <BarReport title="Why deals closed without a sale" rows={tally(closed.filter((deal) => deal.stage !== 'won').map((deal) => deal.closeReason))} unit="deals" empty="None closed in this period." />
        <BarReport title="Where won deals came from" rows={tally(closed.filter((deal) => deal.stage === 'won').map((deal) => deal.source))} unit="deals" empty="None won in this period." />
        {events ? <BarReport title="Average days in each stage" rows={averageStageDays(events, deals, track)} unit="days" empty="No deals have moved stage yet." note="All time. Counts a stage once a deal has left it." />
          : <NotSetUp title="Average days in each stage">Needs the status history table in the database.</NotSetUp>}
      </div>
    </>
  );
}

/** Signal Path CRM: how leads and deals are going, and who sells to us most. */
export function ReportsPage({ currentUserRole }: { currentUserRole: UserRole }) {
  const fullAccess = hasFullAccessRole(currentUserRole);
  const now = useMemo(() => new Date(), []);
  const [report, setReport] = useState<Report>('leads');
  const [track, setTrack] = useState<DealTrack>('buy');
  const [period, setPeriod] = useState<ReportPeriod>(90);
  const [attempt, setAttempt] = useState(0);
  const [events, setEvents] = useState<CrmStatusEvent[] | null>(null);
  const leads = useLeads(fullAccess, attempt);
  const deals = useDeals(fullAccess, attempt);
  const current = report === 'leads' ? leads : deals;

  useEffect(() => {
    if (!fullAccess) return;
    let cancelled = false;
    crmAppApi.listCrmStatusEvents().then((result) => { if (!cancelled) setEvents(result.ready ? result.rows : null); }).catch(() => { if (!cancelled) setEvents(null); });
    return () => { cancelled = true; };
  }, [fullAccess, attempt]);

  if (!fullAccess) {
    return <AppPageLayout><WorkflowPageHeader eyebrow="CRM" title="Reports" /><PanelMessage>Reports are limited to admin, owner and developer accounts.</PanelMessage></AppPageLayout>;
  }

  return (
    <AppPageLayout>
      <WorkflowPageHeader eyebrow="CRM" title="Reports" />
      <Toolbar>
        <FilterChips label="Report" options={REPORTS} value={report} onChange={setReport} />
        {report === 'deals' && deals.data?.ready ? (
          <>
            <FilterChips label="Track" options={DEAL_TRACKS.map((value) => ({ value, label: DEAL_TRACK_LABELS[value] }))} value={track} onChange={setTrack} />
            <select aria-label="Closed in" value={String(period)} onChange={(event) => setPeriod(REPORT_PERIODS.find((option) => String(option.value) === event.target.value)?.value ?? 'all')} className="rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-1.5 text-sm text-[var(--ink)] lg:ml-auto">
              {REPORT_PERIODS.map((option) => <option key={option.value} value={String(option.value)}>{option.label}</option>)}
            </select>
          </>
        ) : null}
      </Toolbar>
      {report === 'sellers' ? <DashboardSellersSection showWarnings />
        : current.failed ? <LoadError message="This report could not load. The database may be busy; try again in a moment." onRetry={() => setAttempt((value) => value + 1)} />
        : !current.data ? <PanelMessage>Loading report…</PanelMessage>
          : report === 'leads' ? <LeadReport leads={leads.data?.leads ?? []} now={now} />
            : deals.data?.ready ? <DealReport deals={deals.data.deals} events={events} track={track} period={period} now={now} />
              : <NotSetUp title="No deals to report on yet">Won and lost, close reasons, sources and time in each stage show here once deals have a table in the database.</NotSetUp>}
    </AppPageLayout>
  );
}

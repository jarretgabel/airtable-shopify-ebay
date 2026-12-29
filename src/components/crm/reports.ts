/** Signal Path CRM: the numbers behind the Reports page (#64). Leads come from stored quote requests; deals need their tables. */
import type { CrmDeal, CrmStatusEvent, DealTrack } from '@/services/app-api/crm';
import { summarizeDeals } from './deals';
import type { CrmLead } from './leads';
import { CLOSED_STAGES, STAGE_LABELS, TRACK_STAGES } from './pipeline';

export const CRM_REPORTS_PATH = '/crm/reports';

export interface ReportRow { label: string; value: number }

const DAY_MS = 86_400_000;
const NOT_GIVEN = 'Not given';

/** How many of each label, the most common first. Past `top`, the rest become one "Everything else" row. */
export function tally(labels: Array<string | null>, top = 8): ReportRow[] {
  const counts = new Map<string, ReportRow>();
  let blank = 0;
  for (const raw of labels) {
    const label = raw?.trim();
    if (!label) { blank += 1; continue; }
    const key = label.toLowerCase();
    const row = counts.get(key);
    if (row) row.value += 1;
    else counts.set(key, { label, value: 1 });
  }
  const rows = [...counts.values()].sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
  const rest = rows.slice(top).reduce((sum, row) => sum + row.value, 0);
  return [...rows.slice(0, top), ...(rest ? [{ label: 'Everything else', value: rest }] : []), ...(blank ? [{ label: NOT_GIVEN, value: blank }] : [])];
}

const AGES: Array<{ label: string; under: number }> = [
  { label: 'Under a week', under: 7 },
  { label: '1 to 4 weeks', under: 30 },
  { label: '1 to 3 months', under: 90 },
  { label: '3 to 6 months', under: 180 },
  { label: '6 to 12 months', under: 365 },
  { label: 'Over a year', under: Number.POSITIVE_INFINITY },
];

/** How long open leads have waited, newest first. */
export function leadAges(leads: CrmLead[], now: Date): ReportRow[] {
  const rows = AGES.map(({ label }) => ({ label, value: 0 }));
  for (const lead of leads) {
    const days = (now.getTime() - Date.parse(lead.submittedAt)) / DAY_MS;
    const index = AGES.findIndex(({ under }) => days < under);
    if (lead.open && !lead.dealId && index >= 0) rows[index].value += 1;
  }
  return rows;
}

/** Open deals in each open stage, in order. */
export function stageCounts(deals: CrmDeal[], track: DealTrack): ReportRow[] {
  return TRACK_STAGES[track].filter((stage) => !CLOSED_STAGES.has(stage))
    .map((stage) => ({ label: STAGE_LABELS[stage], value: deals.filter((deal) => deal.track === track && deal.stage === stage).length }));
}

export type ReportPeriod = 30 | 90 | 365 | 'all';

export const REPORT_PERIODS: Array<{ value: ReportPeriod; label: string }> = [
  { value: 30, label: 'Last 30 days' }, { value: 90, label: 'Last 90 days' }, { value: 365, label: 'Last year' }, { value: 'all', label: 'All time' },
];

/** Deals on this track that closed in the period. */
export function closedDeals(deals: CrmDeal[], track: DealTrack, period: ReportPeriod, now: Date): CrmDeal[] {
  const since = period === 'all' ? Number.NEGATIVE_INFINITY : now.getTime() - period * DAY_MS;
  return deals.filter((deal) => deal.track === track && CLOSED_STAGES.has(deal.stage) && Date.parse(deal.stageChangedAt ?? deal.createdAt) >= since);
}

export interface ClosedSummary { won: number; wonCents: number; lost: number; unqualified: number; /** Won out of won and lost, 0 to 100; null with neither. */ winRate: number | null }

export function summarizeClosed(closed: CrmDeal[]): ClosedSummary {
  const count = (stage: CrmDeal['stage']) => closed.filter((deal) => deal.stage === stage).length;
  const won = count('won');
  const lost = count('lost');
  return { won, wonCents: summarizeDeals(closed.filter((deal) => deal.stage === 'won')).valueCents, lost, unqualified: count('unqualified'), winRate: won + lost ? Math.round((won / (won + lost)) * 100) : null };
}

/** Average days deals spent in each open stage, counting only stages they have left. */
export function averageStageDays(events: CrmStatusEvent[], deals: CrmDeal[], track: DealTrack): ReportRow[] {
  const mine = new Set(deals.filter((deal) => deal.track === track).map((deal) => deal.id));
  const byDeal = new Map<string, CrmStatusEvent[]>();
  for (const event of events) {
    if (event.entity === 'deal' && mine.has(event.entityId)) byDeal.set(event.entityId, [...(byDeal.get(event.entityId) ?? []), event]);
  }
  const spent = new Map<string, number[]>();
  for (const list of byDeal.values()) {
    const ordered = [...list].sort((a, b) => a.changedAt.localeCompare(b.changedAt));
    ordered.slice(1).forEach((event, index) => {
      const from = ordered[index];
      spent.set(from.toStatus, [...(spent.get(from.toStatus) ?? []), (Date.parse(event.changedAt) - Date.parse(from.changedAt)) / DAY_MS]);
    });
  }
  return TRACK_STAGES[track].filter((stage) => !CLOSED_STAGES.has(stage) && spent.has(stage)).map((stage) => {
    const days = spent.get(stage) ?? [];
    return { label: STAGE_LABELS[stage], value: Math.round((days.reduce((sum, value) => sum + value, 0) / days.length) * 10) / 10 };
  });
}

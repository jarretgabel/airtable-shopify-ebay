/** Signal Path CRM: the Deals board and its views (#60). Stages, dates and the form are in pipeline.ts. */
import type { CrmDeal, DealStage, DealTrack } from '@/services/app-api/crm';
import { todayIso } from './pickups';
import { CLOSED_STAGES, daysInStage, FOLLOW_UP_STAGES } from './pipeline';
import { isCold, lastDealContact, waitingSince, type ThreadLookup } from './waiting';

export const CRM_DEALS_PATH = '/crm/deals';
/** The old address of this page; it sends people to Deals. */
export const CRM_PIPELINE_PATH = '/crm/pipeline';

export type DealView = 'board' | 'reply' | 'due' | 'cold' | 'closed';

export const DEAL_VIEWS: Array<{ value: DealView; label: string }> = [
  { value: 'board', label: 'Board' },
  { value: 'reply', label: 'Needs a reply' },
  { value: 'due', label: 'Follow-up due' },
  { value: 'cold', label: 'Going cold' },
  { value: 'closed', label: 'Closed' },
];

export const dealPath = (id: string): string => `${CRM_DEALS_PATH}/${encodeURIComponent(id)}`;
export const dealViewPath = (view: DealView): string => (view === 'board' ? CRM_DEALS_PATH : `${CRM_DEALS_PATH}?view=${view}`);

export function dealViewFrom(search: string): DealView {
  const value = new URLSearchParams(search).get('view');
  return DEAL_VIEWS.find((view) => view.value === value)?.value ?? 'board';
}

export function parseDealId(path: string): string | null {
  const match = path.match(/^\/crm\/deals\/([^/]+)$/);
  if (!match) return null;
  try { return decodeURIComponent(match[1]); } catch { return null; }
}

export interface DealColumnDef { id: string; label: string; stages: DealStage[] }

/** Open stages only. The five follow-ups share one column, with the number on each card, so the board fits a screen. */
export const BOARD_COLUMNS: Record<DealTrack, DealColumnDef[]> = {
  buy: [
    { id: 'potential', label: 'Potential', stages: ['potential'] },
    { id: 'quote-sent', label: 'Quote sent', stages: ['quote-sent'] },
    { id: 'following-up', label: 'Following up', stages: FOLLOW_UP_STAGES },
    { id: 'accepted', label: 'Accepted', stages: ['accepted'] },
    { id: 'scheduled', label: 'Scheduled', stages: ['scheduled'] },
    { id: 'picked-up', label: 'Picked up', stages: ['picked-up'] },
  ],
  sell: [
    { id: 'new', label: 'New', stages: ['new'] },
    { id: 'contacted', label: 'Contacted', stages: ['contacted'] },
    { id: 'quoted', label: 'Quoted', stages: ['quoted'] },
  ],
};

/** Days in each stage before the next follow-up is due, from CRM settings. */
export type StageDays = Partial<Record<DealStage, number>>;

/**
 * The timing used until it is changed in CRM settings: days in a stage before the next follow-up. Ed's Zendesk follow-up templates are for 7, 14, 30, 60 and 75 days after
 * the quote, so these are the gaps between them. Any other open stage is flagged after a week.
 */
export const FOLLOW_UP_AFTER_DAYS: StageDays = {
  'quote-sent': 7, 'follow-up-1': 7, 'follow-up-2': 16, 'follow-up-3': 30, 'follow-up-4': 15,
};
export const DEFAULT_AFTER_DAYS = 7;

/** Time to chase it. A pickup with a day set waits until that day has passed. */
export function isDealDue(deal: CrmDeal, now: Date, days: StageDays): boolean {
  if (CLOSED_STAGES.has(deal.stage)) return false;
  if (deal.stage === 'scheduled' && deal.expectedOn) return deal.expectedOn < todayIso(now);
  return daysInStage(deal, now) >= (days[deal.stage] ?? DEFAULT_AFTER_DAYS);
}

export function searchDeals(deals: CrmDeal[], search: string): CrmDeal[] {
  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return deals;
  return deals.filter((deal) => {
    const haystack = [deal.title, deal.contactName, deal.contactEmail, deal.owner, deal.nextStep].join(' ').toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
}

export interface DealColumn extends DealColumnDef { deals: CrmDeal[]; valueCents: number }

const sumCents = (deals: CrmDeal[]): number => deals.reduce((sum, deal) => sum + (deal.valueCents ?? 0), 0);
const stageDate = (deal: CrmDeal): string => deal.stageChangedAt ?? deal.createdAt;

/** The ones to chase first, then the longest waiting. */
function byUrgency(now: Date, days: StageDays): (a: CrmDeal, b: CrmDeal) => number {
  return (a, b) => Number(isDealDue(b, now, days)) - Number(isDealDue(a, now, days)) || stageDate(a).localeCompare(stageDate(b));
}

export function buildBoard(deals: CrmDeal[], track: DealTrack, now: Date, days: StageDays): DealColumn[] {
  return BOARD_COLUMNS[track].map((column) => {
    const list = deals.filter((deal) => deal.track === track && column.stages.includes(deal.stage)).sort(byUrgency(now, days));
    return { ...column, deals: list, valueCents: sumCents(list) };
  });
}

/** The date a waiting deal counts from, or null when it is not waiting. A pickup with a day set isn't cold before that day. */
function dealWaitDate(deal: CrmDeal, view: 'reply' | 'cold', now: Date, threadsFor: ThreadLookup): string | null {
  const threads = threadsFor({ dealId: deal.id, contactId: deal.contactId, email: deal.contactEmail });
  if (view === 'reply') return waitingSince(threads);
  if (deal.stage === 'scheduled' && deal.expectedOn && deal.expectedOn >= todayIso(now)) return null;
  const last = lastDealContact(deal, threads);
  return isCold(last, now) ? last : null;
}

/** One track's deals in a view: due ones by urgency, waiting replies longest first, cold ones most recent first, closed ones newest first. */
export function dealsInView(deals: CrmDeal[], track: DealTrack, view: DealView, now: Date, days: StageDays, threadsFor: ThreadLookup = () => []): CrmDeal[] {
  const mine = deals.filter((deal) => deal.track === track);
  if (view === 'closed') return mine.filter((deal) => CLOSED_STAGES.has(deal.stage)).sort((a, b) => stageDate(b).localeCompare(stageDate(a)));
  const open = mine.filter((deal) => !CLOSED_STAGES.has(deal.stage));
  if (view === 'reply' || view === 'cold') {
    return open.flatMap((deal) => { const at = dealWaitDate(deal, view, now, threadsFor); return at ? [{ deal, at: Date.parse(at) }] : []; })
      .sort((a, b) => (view === 'reply' ? a.at - b.at : b.at - a.at)).map(({ deal }) => deal);
  }
  return (view === 'due' ? open.filter((deal) => isDealDue(deal, now, days)) : open).sort(byUrgency(now, days));
}

export function summarizeDeals(deals: CrmDeal[]): { count: number; valueCents: number } {
  return { count: deals.length, valueCents: sumCents(deals) };
}

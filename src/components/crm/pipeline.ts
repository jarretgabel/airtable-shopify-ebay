/**
 * Signal Path CRM: the deal pipeline. Two tracks (crm-plan-2026-12-14, section 3):
 * buying gear in (StereoBuyers) and selling to customers (retail). The stages are a starting point for Ed and Adam to correct.
 * There is no deals table yet (plan migration 0027): the page reads GET /api/dashboard/crm/deals, which answers 404 for now.
 */
import type { CrmDeal, CrmInquiry, DealStage, DealTrack } from '@/services/app-api/crm';
import { formatMoney } from './contactDirectory';

export type { CrmDeal, DealStage, DealTrack };

export const CRM_PIPELINE_PATH = '/crm/pipeline';

export const DEAL_TRACKS: DealTrack[] = ['buy', 'sell'];

export const DEAL_TRACK_LABELS: Record<DealTrack, string> = { buy: 'Buying gear', sell: 'Selling' };
export const DEAL_TRACK_HINTS: Record<DealTrack, string> = { buy: 'StereoBuyers: people selling to us', sell: 'Retail: customers buying from us' };

export const TRACK_STAGES: Record<DealTrack, DealStage[]> = {
  buy: ['lead', 'quote-sent', 'offer-accepted', 'received', 'paid'],
  sell: ['new', 'contacted', 'quoted', 'won', 'lost'],
};

export const STAGE_LABELS: Record<DealStage, string> = {
  lead: 'Lead',
  'quote-sent': 'Quote sent',
  'offer-accepted': 'Offer accepted',
  received: 'Received',
  paid: 'Paid',
  new: 'New',
  contacted: 'Contacted',
  quoted: 'Quoted',
  won: 'Won',
  lost: 'Lost',
};

/** Stages where the deal is finished; they don't count toward "open". */
export const CLOSED_STAGES: ReadonlySet<DealStage> = new Set<DealStage>(['paid', 'won', 'lost']);

export function trackOf(stage: DealStage): DealTrack {
  return TRACK_STAGES.buy.includes(stage) ? 'buy' : 'sell';
}

export interface StageColumn {
  stage: DealStage;
  deals: CrmDeal[];
  valueCents: number;
}

/** One column per stage of the track, newest stage change first inside each column. */
export function groupByStage(deals: CrmDeal[], track: DealTrack, search = ''): StageColumn[] {
  const term = search.trim().toLowerCase();
  const inTrack = deals
    .filter((deal) => deal.track === track)
    .filter((deal) => !term || [deal.title, deal.contactName, deal.contactEmail, deal.owner, deal.nextStep]
      .some((value) => value?.toLowerCase().includes(term)));
  return TRACK_STAGES[track].map((stage) => {
    const list = inTrack
      .filter((deal) => deal.stage === stage)
      .sort((a, b) => (b.stageChangedAt ?? b.createdAt).localeCompare(a.stageChangedAt ?? a.createdAt));
    return { stage, deals: list, valueCents: list.reduce((sum, deal) => sum + (deal.valueCents ?? 0), 0) };
  });
}

export interface TrackSummary { open: number; openValueCents: number }

export function summarizeTrack(deals: CrmDeal[], track: DealTrack): TrackSummary {
  const open = deals.filter((deal) => deal.track === track && !CLOSED_STAGES.has(deal.stage));
  return { open: open.length, openValueCents: open.reduce((sum, deal) => sum + (deal.valueCents ?? 0), 0) };
}

export function formatCents(cents: number | null): string {
  return cents === null ? '—' : formatMoney(cents / 100);
}

/** Whole days since the deal entered its stage ("today" is 0). */
export function daysInStage(deal: Pick<CrmDeal, 'stageChangedAt' | 'createdAt'>, now: Date): number {
  const since = new Date(deal.stageChangedAt ?? deal.createdAt);
  if (Number.isNaN(since.getTime())) return 0;
  return Math.max(0, Math.floor((now.getTime() - since.getTime()) / 86_400_000));
}

export function stageAgeLabel(days: number): string {
  if (days === 0) return 'Today';
  if (days === 1) return '1 day';
  return `${days} days`;
}

export interface DealDraft {
  track: DealTrack;
  stage: DealStage;
  title: string;
  contactId: string | null;
  contactLabel: string;
  value: string;
  owner: string;
  nextStep: string;
  expectedOn: string;
  notes: string;
  inquiryId: string | null;
}

export function emptyDeal(track: DealTrack = 'sell'): DealDraft {
  return { track, stage: TRACK_STAGES[track][0], title: '', contactId: null, contactLabel: '', value: '', owner: '', nextStep: '', expectedOn: '', notes: '', inquiryId: null };
}

export function draftFromDeal(deal: CrmDeal): DealDraft {
  return {
    track: deal.track,
    stage: deal.stage,
    title: deal.title,
    contactId: deal.contactId,
    contactLabel: deal.contactName ?? deal.contactEmail ?? '',
    value: deal.valueCents === null ? '' : String(deal.valueCents / 100),
    owner: deal.owner ?? '',
    nextStep: deal.nextStep ?? '',
    expectedOn: deal.expectedOn ?? '',
    notes: deal.notes ?? '',
    inquiryId: deal.inquiryId,
  };
}

/** "Make deal" from an Inbox inquiry: the subject becomes the title, the sender the contact, eBay/Shopify/web asks start on the sell side. */
export function draftFromInquiry(inquiry: CrmInquiry, track: DealTrack = 'sell'): DealDraft {
  const who = inquiry.contactName ?? inquiry.fromName ?? inquiry.fromEmail ?? inquiry.fromPhone ?? '';
  return {
    ...emptyDeal(track),
    title: (inquiry.subject ?? inquiry.itemLabel ?? '').trim(),
    contactId: inquiry.contactId,
    contactLabel: who,
    notes: inquiry.message ? `From the ${inquiry.channel} inquiry: ${inquiry.message}`.slice(0, 2000) : '',
    inquiryId: inquiry.id,
  };
}

export type DealErrors = Partial<Record<'title' | 'contact' | 'value' | 'expectedOn' | 'stage', string>>;

/** Dollars typed as "1,250" or "$1250.50" -> cents; null when blank; NaN when not a number. */
export function parseDollars(value: string): number | null {
  const clean = value.replace(/[$,\s]/g, '');
  if (!clean) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return Number.NaN;
  return Math.round(Number(clean) * 100);
}

export function validateDeal(draft: DealDraft): DealErrors {
  const errors: DealErrors = {};
  if (!draft.title.trim()) errors.title = 'Say what the deal is, e.g. "McIntosh MC275 trade-in".';
  else if (draft.title.trim().length > 140) errors.title = 'Keep the title under 140 characters.';
  if (!draft.contactId && !draft.contactLabel.trim()) errors.contact = 'Pick who the deal is with.';
  if (Number.isNaN(parseDollars(draft.value))) errors.value = 'Use a dollar amount, like 1,250.';
  if (draft.expectedOn && !/^\d{4}-\d{2}-\d{2}$/.test(draft.expectedOn)) errors.expectedOn = 'Pick a date.';
  if (!TRACK_STAGES[draft.track].includes(draft.stage)) errors.stage = 'Pick a stage on this track.';
  return errors;
}

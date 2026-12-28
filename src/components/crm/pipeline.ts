/**
 * Signal Path CRM: deal stages, dates and the deal form (#60). Two tracks: buying gear in (StereoBuyers) and selling (retail).
 * The buying stages are the ones Ed uses in Zendesk Sell. The board and views are in deals.ts.
 * There is no deals table yet: the pages read GET /api/dashboard/crm/deals, which answers 404 for now.
 */
import type { CrmDeal, CrmInquiry, DealStage, DealTrack } from '@/services/app-api/crm';
import { formatMoney } from './contactDirectory';
import { gearSummary, leadName, type CrmLead } from './leads';

export type { CrmDeal, DealStage, DealTrack };

export const DEAL_TRACKS: DealTrack[] = ['buy', 'sell'];

export const DEAL_TRACK_LABELS: Record<DealTrack, string> = { buy: 'Buying gear', sell: 'Selling' };
export const DEAL_TRACK_HINTS: Record<DealTrack, string> = { buy: 'StereoBuyers: people selling to us', sell: 'Retail: customers buying from us' };

export const FOLLOW_UP_STAGES: DealStage[] = ['follow-up-1', 'follow-up-2', 'follow-up-3', 'follow-up-4', 'follow-up-5'];

/** Every stage in order, the closed ones last. Zendesk also has "ACTIONABLE"; it is left out until Ed says what it means. */
export const TRACK_STAGES: Record<DealTrack, DealStage[]> = {
  buy: ['potential', 'quote-sent', ...FOLLOW_UP_STAGES, 'accepted', 'scheduled', 'picked-up', 'won', 'unqualified', 'lost'],
  sell: ['new', 'contacted', 'quoted', 'won', 'lost'],
};

export const STAGE_LABELS: Record<DealStage, string> = {
  potential: 'Potential',
  'quote-sent': 'Quote sent',
  'follow-up-1': 'Follow-up 1',
  'follow-up-2': 'Follow-up 2',
  'follow-up-3': 'Follow-up 3',
  'follow-up-4': 'Follow-up 4',
  'follow-up-5': 'Follow-up 5',
  accepted: 'Accepted',
  scheduled: 'Scheduled',
  'picked-up': 'Picked up',
  unqualified: 'Unqualified',
  new: 'New',
  contacted: 'Contacted',
  quoted: 'Quoted',
  won: 'Won',
  lost: 'Lost',
};

/** Stages where the deal is finished; they don't count toward "open". */
export const CLOSED_STAGES: ReadonlySet<DealStage> = new Set<DealStage>(['won', 'unqualified', 'lost']);

/** The reasons Zendesk asks for today. Ed still has to say which ones to keep. */
export const CLOSE_REASONS: Partial<Record<DealStage, string[]>> = {
  lost: ['Offer too low', 'Lost to competition', 'Sold privately or given away', 'Decided not to sell now', 'Cold, not worth pursuing', 'Poor follow-up', 'Other'],
  unqualified: ['Decided to keep it', 'Lost in shipping', 'Damaged or poor condition', 'Not the decision maker', 'Not the right timing', 'Other'],
};

/** Where deals come from, from Zendesk's list. */
export const DEAL_SOURCES = ['Quote form', 'Email', 'eBay', 'Phone', 'Our website', 'Referral', 'Returning customer', 'Word of mouth', 'Other'];

/** Where a deal can go next, the usual step first. A quote can be accepted at any point in the follow-ups. */
export function movesFrom(deal: Pick<CrmDeal, 'track' | 'stage'>): DealStage[] {
  if (CLOSED_STAGES.has(deal.stage)) return [];
  const stages = TRACK_STAGES[deal.track];
  const next = stages[stages.indexOf(deal.stage) + 1];
  const waiting = deal.stage === 'quote-sent' || FOLLOW_UP_STAGES.includes(deal.stage);
  return waiting && next !== 'accepted' ? [next, 'accepted'] : [next];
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
  source: string | null;
  closeReason: string;
  itemRecordIds: string[];
}

export function emptyDeal(track: DealTrack = 'sell'): DealDraft {
  return { track, stage: TRACK_STAGES[track][0], title: '', contactId: null, contactLabel: '', value: '', owner: '', nextStep: '', expectedOn: '', notes: '', inquiryId: null, source: null, closeReason: '', itemRecordIds: [] };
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
    source: deal.source,
    closeReason: deal.closeReason ?? '',
    itemRecordIds: deal.itemRecordIds,
  };
}

/** "Make a deal" from a lead: the gear is the title and the seller is the contact, as Zendesk's Convert does. */
export function draftFromLead(lead: CrmLead): DealDraft {
  return {
    ...emptyDeal('buy'),
    title: gearSummary(lead),
    contactLabel: leadName(lead),
    source: lead.source,
    itemRecordIds: lead.gear.map((item) => item.recordId),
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

export type DealErrors = Partial<Record<'title' | 'contact' | 'value' | 'expectedOn' | 'stage' | 'closeReason', string>>;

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
  if (CLOSE_REASONS[draft.stage] && !draft.closeReason) errors.closeReason = 'Say why it closed.';
  return errors;
}

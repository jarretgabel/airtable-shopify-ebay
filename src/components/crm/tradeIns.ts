import type { CrmTradeIn, CrmTradeInInput, TradeInStage } from '@/services/app-api/crm';
import { daysInStage, parseDollars } from './pipeline';

export const CRM_TRADE_INS_PATH = '/crm/trade-ins';

export const TRADE_IN_STAGES: TradeInStage[] = ['requested', 'evaluating', 'offered', 'accepted', 'declined'];
export const OPEN_TRADE_IN_STAGES = new Set<TradeInStage>(['requested', 'evaluating', 'offered']);

export const TRADE_IN_STAGE_LABELS: Record<TradeInStage, string> = {
  requested: 'Asked',
  evaluating: 'Checking it',
  offered: 'Offer made',
  accepted: 'Accepted',
  declined: 'Declined',
};

/** Days in a stage before the row is flagged, per stage. An offer waiting on the customer gets a nudge sooner. */
export const TRADE_IN_NUDGE_DAYS: Record<TradeInStage, number | null> = {
  requested: 2,
  evaluating: 5,
  offered: 3,
  accepted: null,
  declined: null,
};

export interface TradeInRow extends CrmTradeIn {
  days: number;
  late: boolean;
}

export function tradeInRows(rows: CrmTradeIn[], now: Date): TradeInRow[] {
  return rows.map((row) => {
    const days = daysInStage({ stageChangedAt: row.stageChangedAt, createdAt: row.createdAt }, now);
    const limit = TRADE_IN_NUDGE_DAYS[row.stage];
    return { ...row, days, late: limit !== null && days >= limit };
  });
}

export function nextStepFor(stage: TradeInStage): string {
  switch (stage) {
    case 'requested': return 'Get photos and the model, or book a time to see it.';
    case 'evaluating': return 'Test it and agree a trade value with Adam.';
    case 'offered': return 'Follow up for a yes or no.';
    case 'accepted': return 'Take it in and apply the value to the sale.';
    case 'declined': return 'Nothing; keep the contact warm.';
  }
}

export interface TradeInSummary {
  open: number;
  late: number;
  offeredCents: number;
  acceptedCents: number;
}

export function summarizeTradeIns(rows: TradeInRow[]): TradeInSummary {
  return rows.reduce<TradeInSummary>((sum, row) => ({
    open: sum.open + (OPEN_TRADE_IN_STAGES.has(row.stage) ? 1 : 0),
    late: sum.late + (row.late ? 1 : 0),
    offeredCents: sum.offeredCents + (row.stage === 'offered' ? row.offerCents ?? 0 : 0),
    acceptedCents: sum.acceptedCents + (row.stage === 'accepted' ? row.offerCents ?? 0 : 0),
  }), { open: 0, late: 0, offeredCents: 0, acceptedCents: 0 });
}

export type TradeInView = 'open' | 'late' | 'closed' | 'all';

/** Open first, late ones at the top, then oldest in stage. `ownerName` lets a search find an owner by name. */
export function filterTradeIns(rows: TradeInRow[], view: TradeInView, search: string, ownerName: (owner: string) => string = (owner) => owner): TradeInRow[] {
  const term = search.trim().toLowerCase();
  return rows
    .filter((row) => {
      const open = OPEN_TRADE_IN_STAGES.has(row.stage);
      if (view === 'open' && !open) return false;
      if (view === 'late' && !row.late) return false;
      if (view === 'closed' && open) return false;
      return !term || `${row.tradingIn} ${row.toward ?? ''} ${row.contactName ?? ''} ${row.contactEmail ?? ''} ${row.owner ? `${row.owner} ${ownerName(row.owner)}` : ''}`.toLowerCase().includes(term);
    })
    .sort((a, b) => Number(OPEN_TRADE_IN_STAGES.has(b.stage)) - Number(OPEN_TRADE_IN_STAGES.has(a.stage)) || Number(b.late) - Number(a.late) || b.days - a.days);
}

export interface TradeInDraft {
  contactId: string | null;
  contactLabel: string;
  tradingIn: string;
  toward: string;
  stage: TradeInStage;
  offer: string;
  owner: string;
  notes: string;
}

export function emptyTradeIn(): TradeInDraft {
  return { contactId: null, contactLabel: '', tradingIn: '', toward: '', stage: 'requested', offer: '', owner: '', notes: '' };
}

export function draftFromTradeIn(row: CrmTradeIn): TradeInDraft {
  return {
    contactId: row.contactId,
    contactLabel: row.contactName ?? row.contactEmail ?? '',
    tradingIn: row.tradingIn,
    toward: row.toward ?? '',
    stage: row.stage,
    offer: row.offerCents === null ? '' : String(row.offerCents / 100),
    owner: row.owner ?? '',
    notes: row.notes ?? '',
  };
}

export function tradeInInput(draft: TradeInDraft): CrmTradeInInput {
  const optional = (value: string) => value.trim() || null;
  return {
    contactId: draft.contactId, personName: draft.contactId ? null : draft.contactLabel.trim(), tradingIn: draft.tradingIn.trim(), toward: optional(draft.toward),
    offerCents: parseDollars(draft.offer), stage: draft.stage, owner: optional(draft.owner), notes: optional(draft.notes),
  };
}

export function validateTradeIn(draft: TradeInDraft): Partial<Record<'contact' | 'tradingIn' | 'offer', string>> {
  const errors: Partial<Record<'contact' | 'tradingIn' | 'offer', string>> = {};
  if (!draft.contactId && !draft.contactLabel.trim()) errors.contact = 'Who is trading in?';
  if (!draft.tradingIn.trim()) errors.tradingIn = 'What are they trading in?';
  const offer = parseDollars(draft.offer);
  if (Number.isNaN(offer)) errors.offer = 'Use a dollar amount, like 1,800.';
  else if ((draft.stage === 'offered' || draft.stage === 'accepted') && offer === null) errors.offer = 'Add the offer once one is made.';
  return errors;
}

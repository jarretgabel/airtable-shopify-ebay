import type { CrmLeadTriage, CrmLeadValue } from '@/services/app-api/crm';
import type { SavedReply } from './savedReplies';

/** A saved reply that turns a lead down has a `starter_key` with this prefix, so renaming or rewording it changes nothing here. */
const DECLINE_PREFIX = 'decline-';

const REPLY_BY_REASON: Partial<Record<NonNullable<CrmLeadTriage['reason']>, string>> = {
  'low-value': 'decline-low-value',
  'mass-market': 'decline-low-value',
  'poor-condition': 'decline-low-value',
  'too-niche': 'decline-too-niche',
  'not-hi-fi': 'decline-not-what-we-buy',
};

/** The reply to open with. None when the check didn't flag the lead, or it isn't an offer to sell: then a person picks. */
export function suggestedDecline(triage: CrmLeadTriage | undefined): string | undefined {
  return triage?.likelyJunk && triage.reason ? REPLY_BY_REASON[triage.reason] : undefined;
}

export function splitDeclines(replies: SavedReply[]): { declines: SavedReply[]; others: SavedReply[] } {
  const declines = replies.filter((reply) => reply.id.startsWith(DECLINE_PREFIX));
  return { declines, others: replies.filter((reply) => reply.category === 'selling-to-us' && !declines.includes(reply)) };
}

/** Only when every item was priced, so one unpriced piece never reads as worthless. */
function valueReason(value: CrmLeadValue | undefined): string {
  const amount = value?.feedback?.value ?? (value && value.unpriced === 0 ? value.likely : null);
  if (amount === null || amount >= 1000) return '';
  if (amount < 250) return 'Low value: under $250';
  return amount < 500 ? 'Low value: $250 to $500' : 'Low value: $500 to $1,000';
}

/** The unqualified reason that fits the reply. Empty when it isn't clear, or the team took that reason off their list. */
export function declineReason(replyId: string | undefined, triage: CrmLeadTriage | undefined, value: CrmLeadValue | undefined, reasons: string[]): string {
  const guess = () => {
    if (replyId?.startsWith('decline-too-far')) return 'Too far away';
    if (replyId === 'decline-too-niche') return 'Too niche';
    if (replyId === 'decline-not-what-we-buy') return 'Not hi-fi';
    if (replyId?.startsWith('decline-low-value')) return triage?.reason === 'poor-condition' ? 'Damaged or poor condition' : valueReason(value);
    return !replyId && triage?.reason === 'not-a-lead' ? 'General email, not a lead' : '';
  };
  const reason = guess();
  return reasons.includes(reason) ? reason : '';
}

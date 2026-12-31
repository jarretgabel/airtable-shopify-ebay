import { postJson } from './http';
import { listOr404 } from './optionalList';

export type ValueRating = 'up' | 'down';
export type ValueFeedback = { rating: ValueRating; value: number | null };

/** What the hourly AI check thinks a quote request would sell for (#102). A guide to what to look at first, never an offer. */
export interface CrmLeadValue {
  submissionKey: string;
  /** Totals in dollars for the items it could price; null when there were none. */
  low: number | null;
  likely: number | null;
  high: number | null;
  /** $2,000 and up, $1,000 and up, or less. Null when it can't tell. */
  level: 'high' | 'medium' | 'low' | null;
  /** Items left out of the total. */
  unpriced: number;
  items: Array<{ title: string; low: number | null; high: number | null; explanation: string | null }>;
  /** The team's answer; `value` is their own figure, when they gave one. */
  feedback: ValueFeedback | null;
}

export function listCrmLeadValues(): Promise<{ ready: boolean; rows: CrmLeadValue[] }> {
  return listOr404<CrmLeadValue>('/api/dashboard/crm/lead-values', 'values');
}

/** Null takes the answer back. */
export async function saveCrmValueFeedback(leadKey: string, feedback: ValueFeedback | null): Promise<CrmLeadValue> {
  return (await postJson<{ value: CrmLeadValue }>(`/api/dashboard/crm/leads/${encodeURIComponent(leadKey)}/value-feedback`, feedback ?? { rating: null })).value;
}
